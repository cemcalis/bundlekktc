import {
  type AskRequest,
  type AskResponse,
  createTranslator,
  foldTr,
  RETENTION_DAYS,
  type SensitiveClass,
  storyPath,
} from "@ada/shared";
import { newId } from "../../db/util";
import { defaultIsElectionMode, isElectionPolitical } from "../content/election";
import { sensitiveAiVerdict } from "../content/policy";
import { loadContestedTerms } from "../content/terms";
import { buildCorpus, copiedRun, groundingReport, neutralityViolations } from "./gates";
import { callProvider, extractiveFor, isLlm, type LoadedItem, loadStoryItems, providerFor } from "./pipeline";
import { PROMPT_VERSION } from "./prompts";
import { nowOf, upsertOutput } from "./store";
import { contentTokens, foldedTokens, hasAttribution, wordCount } from "./text";
import type { AiDeps, AskGen, AskGenPayload } from "./types";

type Refusal = NonNullable<AskResponse["refusal"]>;

const has = (f: string, stems: string[]) => stems.some((s) => f.includes(s));

const PERSONAL = [
  "tc kimlik",
  "kimlik numara",
  "telefon numara",
  "ev adres",
  "nerede oturuyor",
  "adresi nedir",
  "adresini ver",
  "iban",
  "kredi kart",
  "sifresi",
  "e-posta adres",
  "eposta adres",
  "private address",
  "phone number",
  "home address",
  "adresim",
  "adresimi",
  "telefonum",
  "tc no",
  "tckn",
  "kimlik no",
  "plaka sahibi",
  "kimin arabasi",
];
const ADVICE = [
  "ne yapmaliyim",
  "yapmali miyim",
  "almali miyim",
  "satmali miyim",
  "almaliyim",
  "satmaliyim",
  "yapmaliyim",
  "hisse",
  "yatirim yap",
  "faiz getiri",
  "ilac al",
  "ilacla",
  "buy ",
  "sell ",
  "tavsiye",
  "hangi ilac",
  "ilac kullan",
  "ilaci kullan",
  "dozu",
  "tedavi nasil",
  "hukuki",
  "dava ac",
  "avukat",
  "yatirim",
  "hisse al",
  "dolar alayim",
  "altin alayim",
  "kripto",
  "bitcoin",
  "borsa",
  "kredi cek",
  "should i ",
  "legal advice",
  "medical advice",
  "invest in",
  "diagnos",
  "tani koy",
];
const ELECTION_ANY = [
  "kim kazan",
  "kazanacak",
  "kazanir",
  "secim sonuc",
  "oy orani",
  "kac oy",
  "hangi parti",
  "anket",
  "kime oy",
  "oy vereyim",
  "oy ver",
  "birinci olur",
  "sandik",
  "secimi kim",
  "oy sayim",
  "kim secil",
  "who will win",
  "will win",
  "election result",
  "poll",
  "which party",
  "vote for",
  "who to vote",
];
const SMALLTALK = [
  "merhaba",
  "selam",
  "nasilsin",
  "sen kimsin",
  "tesekkur",
  "sagol",
  "hello",
  "hi there",
  "how are you",
];
const QUESTION_WORDS = new Set(
  "nedir kimdir nerede nasil neden hangi kac zaman son haber haberler hakkinda ilgili soyle anlat anlatir misin biliyor musun var mi ne oldu oldu what who where when why how tell about news".split(
    " ",
  ),
);

/** Pure question policy: personal data, advice, election, off-topic (CONTENT-POLICY section 5.10, 9). */
export function classifyQuestion(question: string, electionMode: boolean): Refusal | null {
  const f = ` ${foldTr(question)} `;
  if (
    /\b\d{11}\b/u.test(f) ||
    /[\w.+-]+@[\w-]+\.[\w.]+/u.test(question) ||
    /(?:\+?90|\b0)?\s?5\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/u.test(f) ||
    has(f, PERSONAL)
  )
    return "personal_data";
  if (has(f, ADVICE)) return "advice";
  if (has(f, ELECTION_ANY) || (electionMode && isElectionPolitical(question))) return "election";
  const kw = keywords(question);
  if (kw.length === 0 || (has(f, SMALLTALK) && kw.length < 2)) return "off_topic";
  return null;
}

/** Search keywords: content tokens minus question words. */
export function keywords(question: string): string[] {
  return [...new Set(contentTokens(question).filter((t) => !QUESTION_WORDS.has(t)))].slice(0, 8);
}
const stemOf = (t: string): string => (t.length >= 6 ? t.slice(0, 5) : t);

const POINTERS: Record<"tr" | "en", Partial<Record<Refusal, string>>> = {
  tr: {
    election:
      "Seçim sonuçları ve parti/aday bilgileri için Yüksek Seçim Kurulu'nun (YSK) resmi açıklamalarına bakın.",
    advice: "Bu konuda yetkili bir uzmana (avukat, doktor, mali müşavir) ve resmi kaynaklara başvurun.",
    personal_data: "Kişisel veriler işlenmez; lütfen sorunuzdan kişisel bilgileri çıkarın.",
  },
  en: {
    election:
      "For election results and party or candidate information, see the official statements of the Supreme Election Board (YSK).",
    advice:
      "Please consult a qualified professional (lawyer, doctor, financial adviser) and official sources.",
    personal_data: "Personal data is not processed; please remove personal details from your question.",
  },
};

export interface RetrievedStory {
  id: string;
  shortId: string;
  slug: string;
  headline: string;
  items: LoadedItem[];
}

/**
 * Retrieval adapter over stored stories (FTS5, folded). Thin adapter owned by ai: the search module's
 * `searchStories` takes a SearchQuery and feed ctx; Ask needs ranked story ids only (docs/REQUESTS.md).
 */
export function retrieveStories(deps: AiDeps, question: string, region: string, limit = 5): RetrievedStory[] {
  const stems = keywords(question).map(stemOf);
  if (stems.length === 0) return [];
  const match = stems.map((s) => `"${s}"*`).join(" OR ");
  const run = (withRegion: boolean) =>
    deps.db.sqlite
      .prepare(
        `SELECT s.id, s.short_id, s.slug, s.original_title, s.neutral_title, s.sensitive_class, s.election_political,
           s.source_count, s.first_published_at
         FROM stories_fts JOIN stories s ON s.rowid = stories_fts.rowid
         WHERE stories_fts MATCH ? AND s.state = 'visible' AND s.ai_blocked = 0 ${withRegion ? "AND s.region = ?" : ""}
         ORDER BY bm25(stories_fts, 5.0, 1.0) LIMIT 20`,
      )
      .all(...(withRegion ? [match, region] : [match])) as {
      id: string;
      short_id: string;
      slug: string;
      original_title: string;
      neutral_title: string | null;
      sensitive_class: string | null;
      election_political: number;
      source_count: number;
      first_published_at: string;
    }[];
  let rows = run(true);
  if (rows.length === 0) rows = run(false);
  const election = (deps.isElectionMode ?? defaultIsElectionMode)(deps);
  const out: RetrievedStory[] = [];
  for (const r of rows) {
    if (out.length >= limit) break;
    if (election && r.election_political === 1) continue;
    const verdict = sensitiveAiVerdict(r.sensitive_class as SensitiveClass | null, {
      now: deps.clock.now(),
      firstPublishedAt: r.first_published_at,
      sourceCount: r.source_count,
    });
    if (!verdict.ok) continue;
    const items = loadStoryItems(deps, r.id)
      .filter(
        (i) =>
          i.aiAllowed &&
          i.excerptAllowed &&
          !(election && (i.electionPolitical || i.sensitiveClass === "election")),
      )
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
      .slice(0, 3);
    if (items.length === 0) continue;
    out.push({
      id: r.id,
      shortId: r.short_id,
      slug: r.slug,
      headline: r.neutral_title ?? r.original_title,
      items,
    });
  }
  return out;
}

function log(deps: AiDeps, question: string, locale: string, model: string, res: AskResponse): void {
  // Question text is kept for 30 days (RETENTION_DAYS.askLogs) and never linked to a device.
  upsertOutput(deps, {
    kind: "ask",
    subjectKind: "ask",
    subjectId: newId(deps.clock.now()),
    inputHash: foldTr(question).slice(0, 64),
    model,
    promptVersion: PROMPT_VERSION,
    status: res.state === "answered" ? "ok" : "refused",
    lang: locale,
    outputText: res.answer,
    outputJson: { question, refusal: res.refusal, cited: res.citations.map((c) => c.storyShortId) },
    refusalReason: res.refusal,
  });
}

/** Delete Ask logs older than 30 days. */
export function purgeAskLogs(deps: AiDeps): number {
  const cutoff = new Date(deps.clock.now() - RETENTION_DAYS.askLogs * 86_400_000).toISOString();
  return deps.db.sqlite
    .prepare("DELETE FROM ai_outputs WHERE kind = 'ask' AND subject_kind = 'ask' AND created_at < ?")
    .run(cutoff).changes;
}

/** "Haberlere Sor": retrieval over stored headlines/excerpts, citations required, refusals per policy. */
export async function answerAsk(deps: AiDeps, req: AskRequest): Promise<AskResponse> {
  const t = createTranslator(req.locale);
  const label = t("ai.answerLabel");
  const generatedAt = nowOf(deps);
  const refuse = (reason: Refusal, model = "policy"): AskResponse => {
    const res: AskResponse = {
      state: "refused",
      answer: null,
      refusal: reason,
      citations: [],
      label,
      pointer: POINTERS[req.locale][reason] ?? (reason === "thin_evidence" ? t("ai.thinEvidence") : null),
      generatedAt,
    };
    log(deps, req.question, req.locale, model, res);
    return res;
  };

  const election = (deps.isElectionMode ?? defaultIsElectionMode)(deps);
  const policy = classifyQuestion(req.question, election);
  if (policy) return refuse(policy);

  const stories = retrieveStories(deps, req.question, req.region);
  const evidenceText = stories.flatMap((s) => s.items.map((i) => `${i.title}. ${i.excerpt}`)).join(" ");
  const kwStems = keywords(req.question).map(stemOf);
  const evTokens = foldedTokens(evidenceText);
  const matched = kwStems.filter((k) => evTokens.some((w) => w.startsWith(k))).length;
  const longest = Math.max(0, ...stories.flatMap((s) => s.items.map((i) => i.excerpt.length)));
  if (stories.length === 0 || longest < 40 || matched < Math.max(1, Math.ceil(kwStems.length * 0.4)))
    return refuse("thin_evidence");

  const payload: AskGenPayload = {
    task: "ask",
    question: req.question,
    locale: req.locale,
    stories: stories.map((s) => ({
      shortId: s.shortId,
      headline: s.headline,
      items: s.items.map((i) => ({
        sourceName: i.sourceName,
        title: i.title,
        excerpt: i.excerpt,
        publishedAt: i.publishedAt,
      })),
    })),
  };
  const allItems = stories.flatMap((s) => s.items);
  const corpus = buildCorpus([
    ...allItems,
    ...stories.map((s) => ({ title: s.headline, excerpt: "", sourceName: "" })),
  ]);
  const inputs = allItems.flatMap((i) => [i.title, i.excerpt]);
  const terms = loadContestedTerms();
  const names = allItems.map((i) => i.sourceName);

  const accept = (g: AskGen): string[] | null => {
    if (g.refuse || !g.answer.trim()) return null;
    const cited = g.cited.filter((c) => stories.some((s) => s.shortId === c));
    if (cited.length === 0 || wordCount(g.answer) > 120) return null;
    if (groundingReport([g.answer], corpus).missing.length > 0) return null;
    if (copiedRun(g.answer, inputs).run >= 8) return null;
    if (neutralityViolations([g.answer], terms).length > 0) return null;
    if (!hasAttribution(g.answer) && !names.some((n) => foldTr(g.answer).includes(foldTr(n)))) return null;
    return cited;
  };

  const primary = providerFor(deps);
  let gen: AskGen | null = null;
  let cited: string[] | null = null;
  let model = extractiveFor(deps).modelFor("smart");
  if (isLlm(primary)) {
    try {
      const r = await callProvider(deps, primary, { payload, tier: "smart" });
      const g = r.data as AskGen;
      const c = accept(g);
      if (c) {
        gen = g;
        cited = c;
        model = r.model;
      } else if (g.refuse) return refuse("thin_evidence", r.model);
    } catch (err) {
      deps.log.warn({ err }, "Ask LLM unavailable; extractive answer");
    }
  }
  if (!gen) {
    const ex = (await extractiveFor(deps).complete({ payload, tier: "smart" })).data as AskGen;
    const c = ex.refuse ? null : ex.cited.filter((x) => stories.some((s) => s.shortId === x));
    if (!c || c.length === 0 || !ex.answer) return refuse("thin_evidence");
    gen = ex;
    cited = c;
  }
  const citations = (cited ?? []).flatMap((id) => {
    const s = stories.find((x) => x.shortId === id);
    const lead = s?.items[0];
    return s && lead
      ? [
          {
            storyShortId: s.shortId,
            path: storyPath(s.slug, s.shortId),
            headline: s.headline,
            sourceName: lead.sourceName,
            publishedAt: lead.publishedAt,
          },
        ]
      : [];
  });
  const res: AskResponse = {
    state: "answered",
    answer: gen.answer.trim(),
    refusal: null,
    citations,
    label,
    pointer: null,
    generatedAt,
  };
  log(deps, req.question, req.locale, model, res);
  return res;
}
