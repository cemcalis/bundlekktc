import {
  BILMECE_QUESTIONS,
  CATEGORIES,
  type CategorySlug,
  gameNumber,
  kktcLocalToUtcIso,
  shiftDate,
  storyPath,
} from "@ada/shared";
import type { AdaDb } from "../../db";
import { rngFrom, shuffled } from "./rng";

type Kind = "category" | "source" | "order" | "coverage" | "compare";
type Lang = "tr" | "en";
type L = Record<Lang, string[]>;

/** One stored question: choices per language, correct index identical in both. Facts come from story metadata only. */
export interface StoredQuestion {
  kind: Kind;
  headlines: string[];
  choices: L;
  correct: number;
  storyPath: string | null;
}
export interface StoredBilmece {
  date: string;
  number: number;
  /** Date range of the stories used (KKTC dates, inclusive start), for audits. */
  window: { from: string; to: string };
  storyIds: string[];
  questions: StoredQuestion[];
}

interface Row {
  id: string;
  short_id: string;
  slug: string;
  category: string;
  title: string;
  source_count: number;
  first_at: string;
  heat: number;
  src_name: string | null;
}

const dayStartUtc = (d: string) => {
  const [y, m, da] = d.split("-").map(Number) as [number, number, number];
  return kktcLocalToUtcIso(y, m, da);
};

function eligible(sqlite: AdaDb["sqlite"], fromDate: string, toDate: string, electionMode: boolean): Row[] {
  return sqlite
    .prepare(
      `select s.id, s.short_id, s.slug, s.category, s.original_title as title, s.source_count,
              s.first_published_at as first_at, s.heat, so.short_name as src_name
         from stories s
         left join articles a on a.id = s.first_article_id
         left join sources so on so.id = a.source_id
        where s.state = 'visible' and s.sensitive_class is null and s.election_political = 0 and s.ai_blocked = 0
          and s.first_published_at >= ? and s.first_published_at < ?
          and length(s.original_title) between 24 and 140
          ${electionMode ? "and s.category != 'siyaset'" : ""}
        order by s.heat desc, s.id limit 60`,
    )
    .all(dayStartUtc(fromDate), dayStartUtc(toDate)) as Row[];
}

const catName = (slug: string, lang: Lang) => {
  const c = CATEGORIES.find((x) => x.slug === (slug as CategorySlug));
  return c ? c[lang] : slug;
};

const T = {
  tr: { first: "Birinci başlık", second: "İkinci başlık" },
  en: { first: "First headline", second: "Second headline" },
} as const;
const bucketOf = (n: number) => (n <= 1 ? 0 : n === 2 ? 1 : n <= 4 ? 2 : 3);
const BUCKETS: L = {
  tr: ["1 kaynak", "2 kaynak", "3-4 kaynak", "5 ve üzeri"],
  en: ["1 source", "2 sources", "3-4 sources", "5 or more"],
};

function pathOf(r: Row) {
  return storyPath(r.slug, r.short_id);
}

/**
 * Builds the quiz of a KKTC date from the real stories of the previous day (widening the window up to a week when
 * the news was thin). Returns null when there are not enough usable stories.
 */
export function buildBilmece(
  sqlite: AdaDb["sqlite"],
  date: string,
  opts: { electionMode?: boolean; salt?: string } = {},
): StoredBilmece | null {
  let rows: Row[] = [];
  let from = shiftDate(date, -1);
  for (const back of [1, 2, 3, 7]) {
    from = shiftDate(date, -back);
    rows = eligible(sqlite, from, date, !!opts.electionMode);
    if (rows.length >= 6) break;
  }
  if (rows.length < 6) return null;
  const rnd = rngFrom(`ada-bilmece|${opts.salt ?? ""}|${date}`);
  const pool = shuffled(rows.slice(0, 30), rnd);
  // Prefer unused stories; with a thin day reuse one, but never the story the same question already holds.
  const take = (pred: (r: Row) => boolean, used: Set<string>, avoid = "") =>
    pool.find((r) => !used.has(r.id) && pred(r)) ??
    pool.find((r) => !used.has(r.id)) ??
    pool.find((r) => r.id !== avoid && pred(r)) ??
    (pool.find((r) => r.id !== avoid) as Row);
  const used = new Set<string>();
  const questions: StoredQuestion[] = [];
  const mark = (...rs: Row[]) => {
    for (const r of rs) used.add(r.id);
  };

  // 0: category (prefer a story whose category is clear-cut, i.e. not the catch-all "gundem")
  const a = take((r) => r.category !== "gundem", used) as Row;
  mark(a);
  const cats = CATEGORIES.map((c) => c.slug as string);
  const catChoices = shuffled(
    [
      a.category,
      ...shuffled(
        cats.filter((c) => c !== a.category),
        rnd,
      ).slice(0, 3),
    ],
    rnd,
  );
  questions.push({
    kind: "category",
    headlines: [a.title],
    choices: { tr: catChoices.map((c) => catName(c, "tr")), en: catChoices.map((c) => catName(c, "en")) },
    correct: catChoices.indexOf(a.category),
    storyPath: pathOf(a),
  });

  // 1: how many sources covered it (prefer multi-source for a meaningful question)
  const b = take((r) => r.source_count >= 2, used) as Row;
  mark(b);
  questions.push({
    kind: "coverage",
    headlines: [b.title],
    choices: BUCKETS,
    correct: bucketOf(b.source_count),
    storyPath: pathOf(b),
  });

  // 2: first publisher
  const c = take((r) => !!r.src_name, used) as Row;
  mark(c);
  const names = (
    sqlite
      .prepare("select distinct short_name as n from sources where enabled = 1 and short_name != ''")
      .all() as { n: string }[]
  ).map((x) => x.n);
  const poolNames =
    names.length >= 4
      ? names
      : [...new Set([...names, ...rows.map((r) => r.src_name ?? "")])].filter(Boolean);
  const correctName = c.src_name ?? "";
  const nameChoices = shuffled(
    [
      correctName,
      ...shuffled(
        poolNames.filter((n) => n !== correctName),
        rnd,
      ).slice(0, 3),
    ],
    rnd,
  );
  questions.push({
    kind: "source",
    headlines: [c.title],
    choices: { tr: nameChoices, en: nameChoices },
    correct: nameChoices.indexOf(correctName),
    storyPath: pathOf(c),
  });

  // 3: which came first (at least 45 minutes apart)
  const d = take(() => true, used) as Row;
  mark(d);
  const e = take(
    (r) => Math.abs(Date.parse(r.first_at) - Date.parse(d.first_at)) >= 45 * 60_000,
    used,
    d.id,
  ) as Row;
  mark(e);
  const [o1, o2] = rnd() < 0.5 ? [d, e] : [e, d];
  questions.push({
    kind: "order",
    headlines: [o1.title, o2.title],
    choices: { tr: [T.tr.first, T.tr.second], en: [T.en.first, T.en.second] },
    correct: Date.parse(o1.first_at) <= Date.parse(o2.first_at) ? 0 : 1,
    storyPath: null,
  });

  // 4: which had more sources
  const f = take((r) => r.source_count >= 2, used) as Row;
  mark(f);
  const g = take((r) => r.source_count !== f.source_count, used, f.id) as Row;
  mark(g);
  const [c1, c2] = rnd() < 0.5 ? [f, g] : [g, f];
  questions.push({
    kind: "compare",
    headlines: [c1.title, c2.title],
    choices: { tr: [T.tr.first, T.tr.second], en: [T.en.first, T.en.second] },
    correct: c1.source_count >= c2.source_count ? 0 : 1,
    storyPath: null,
  });

  // A tie (only possible when every story has the same count) would make "compare" unanswerable: drop to coverage.
  const q4 = questions[4] as StoredQuestion;
  if (c1.source_count === c2.source_count) {
    q4.kind = "order";
    q4.correct = Date.parse(c1.first_at) <= Date.parse(c2.first_at) ? 0 : 1;
  }
  if (questions.length !== BILMECE_QUESTIONS) return null;
  return {
    date,
    number: gameNumber(date),
    window: { from, to: date },
    storyIds: [...used],
    questions,
  };
}
