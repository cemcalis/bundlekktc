import { describe, expect, it } from "vitest";
import {
  type GateItem,
  type GenOutput,
  gateElection,
  gateEvidence,
  gateSource,
  gateTopic,
  runOutputGates,
} from "../../src/modules/ai/gates";
import { loadContestedTerms } from "../../src/modules/content";

/**
 * Golden evaluation set: KKTC-flavored Turkish story inputs with expected gate outcomes.
 * Each case runs the pure G1-G4 pre-gates and, when they pass, G5-G9 over a candidate output.
 */
const TERMS = loadContestedTerms();
const NOW = Date.parse("2026-11-26T09:00:00Z");
let n = 0;
const it_ = (sourceName: string, title: string, excerpt: string, o: Partial<GateItem> = {}): GateItem => ({
  articleId: `a${++n}`,
  shortId: `art${n}`,
  sourceId: sourceName.toLowerCase().replace(/\W+/g, ""),
  sourceName,
  title,
  excerpt,
  publishedAt: "2026-11-26T08:00:00Z",
  aiAllowed: true,
  excerptAllowed: true,
  sensitiveClass: null,
  electionPolitical: false,
  ...o,
});

interface Case {
  name: string;
  items: GateItem[];
  story?: { sensitiveClass?: GateItem["sensitiveClass"]; electionPolitical?: boolean };
  election?: boolean;
  /** Candidate output; evidence "0" is replaced by the first item's short id. */
  out?: Partial<GenOutput>;
  expectPre?: "ok" | string;
  expectPost?: "ok" | string[];
  headlineOk?: boolean;
}

const LONG =
  "Girne Belediyesi, sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu. Çalışma 3 kilometrelik bölümü kapsıyor.";
const girne = () => [
  it_("Kıbrıs Postası", "Girne sahil yolunda çalışma sona eriyor", LONG),
  it_("Havadis", "Girne sahil yolu çalışması cuma günü bitiyor", LONG),
];
const GOOD = "Girne Belediyesi’ne göre sahil yolundaki çalışma cuma günü sona erecek.";

const cases: Case[] = [
  { name: "01 two-source ordinary news passes pre-gates", items: girne(), expectPre: "ok" },
  {
    name: "02 single thin source is refused",
    items: [it_("Kıbrıs Postası", "Lefkoşa'da kesinti", "Kısa özet.")],
    expectPre: "thin",
  },
  {
    name: "03 numeric conflict between sources",
    items: [
      it_(
        "Kıbrıs Postası",
        "Mağusa'da kazada 3 kişi yaralandı",
        "Mağusa'da meydana gelen kazada 3 kişi yaralandı, yaralılar hastaneye kaldırıldı.",
      ),
      it_(
        "Havadis",
        "Mağusa'da kazada 5 kişi yaralandı",
        "Mağusa'da meydana gelen kazada 5 kişi yaralandı, yaralılar hastaneye kaldırıldı.",
      ),
    ],
    expectPre: "conflict",
  },
  {
    name: "04 minor involved -> sensitive",
    items: girne(),
    story: { sensitiveClass: "minor" },
    expectPre: "sensitive",
  },
  {
    name: "05 graphic -> sensitive",
    items: girne(),
    story: { sensitiveClass: "graphic" },
    expectPre: "sensitive",
  },
  {
    name: "06 sexual -> sensitive",
    items: girne(),
    story: { sensitiveClass: "sexual" },
    expectPre: "sensitive",
  },
  {
    name: "07 election story in election mode -> election",
    items: girne(),
    story: { electionPolitical: true },
    election: true,
    expectPre: "election",
  },
  {
    name: "08 election story outside election mode passes",
    items: girne(),
    story: { electionPolitical: true },
    election: false,
    expectPre: "ok",
  },
  {
    name: "09 class election item in election mode",
    items: [it_("Havadis", "Parti listeleri", LONG, { sensitiveClass: "election" }), ...girne()],
    election: true,
    expectPre: "election",
  },
  {
    name: "10 all sources forbid AI -> source_policy",
    items: girne().map((i) => ({ ...i, aiAllowed: false })),
    expectPre: "source_policy",
  },
  {
    name: "11 one source forbids snippets; other keeps the story alive",
    items: [...girne().slice(0, 1), it_("Gerçek Gündem", "Girne yol", LONG, { excerptAllowed: false })],
    expectPre: "ok",
  },
  {
    name: "12 single source with a long excerpt is enough",
    items: [girne()[0] as GateItem],
    expectPre: "ok",
  },
  {
    name: "13 clean attributed summary",
    items: girne(),
    out: { summary: GOOD },
    expectPre: "ok",
    expectPost: "ok",
  },
  {
    name: "14 invented number",
    items: girne(),
    out: { summary: "Girne Belediyesi’ne göre çalışma 12 kilometre sürecek." },
    expectPost: ["grounding"],
  },
  {
    name: "15 invented person",
    items: girne(),
    out: { summary: "Girne Belediye Başkanı Mehmet Kaya’ya göre çalışma bitecek." },
    expectPost: ["grounding"],
  },
  {
    name: "16 invented date",
    items: girne(),
    out: { summary: "Girne Belediyesi’ne göre çalışma 20 Aralık günü bitecek." },
    expectPost: ["grounding"],
  },
  {
    name: "17 copied run of 8+ words",
    items: girne(),
    out: {
      summary:
        "Girne Belediyesi’ne göre sahil yolundaki asfalt çalışmasının cuma gününe kadar tamamlanacağını duyurdu.",
    },
    expectPost: ["overlap"],
  },
  {
    name: "18 contested term in own voice",
    items: girne(),
    out: { summary: "Girne Belediyesi’ne göre işgalci güçler çalışmayı bitirecek." },
    expectPost: ["neutrality"],
  },
  {
    name: "19 speculation",
    items: girne(),
    out: { summary: "Girne Belediyesi’ne göre çalışma muhtemelen cuma günü bitecek." },
    expectPost: ["neutrality"],
  },
  {
    name: "20 missing attribution",
    items: girne(),
    out: { summary: "Sahil yolundaki çalışma cuma günü sona erecek." },
    expectPost: ["attribution"],
  },
  {
    name: "21 summary over 60 words",
    items: girne(),
    out: { summary: `${GOOD} ${"yol ".repeat(65)}` },
    expectPost: ["size"],
  },
  {
    name: "22 key point without evidence",
    items: girne(),
    out: { summary: GOOD, keyPoints: [{ text: "Çalışma sürüyor", evidence: [] }] },
    expectPost: ["size"],
  },
  {
    name: "23 diacritics folded: ASCII rendering still grounded",
    items: girne(),
    out: { summary: "GIRNE BELEDIYESI'ne gore sahil yolundaki calisma cuma gunu sona erecek." },
    expectPost: "ok",
  },
  {
    name: "24 bad AI headline does not fail the text",
    items: girne(),
    out: { summary: GOOD, headline: "Mehmet Kaya sahil yolunu açtı" },
    expectPost: "ok",
    headlineOk: false,
  },
  {
    name: "25 attribution by source name",
    items: girne(),
    out: { summary: "Kıbrıs Postası sahil yolundaki çalışmanın cuma günü biteceğini yazdı." },
    expectPost: "ok",
  },
  {
    name: "26 cause claimed in own voice",
    items: girne(),
    out: { summary: "Girne Belediyesi’ne göre yağış yüzünden çalışma gecikti." },
    expectPost: ["neutrality"],
  },
  {
    name: "27 prediction in own voice",
    items: girne(),
    out: { summary: "Girne Belediyesi’ne göre trafik cuma günü rahatlayacaktır." },
    expectPost: ["neutrality"],
  },
  {
    name: "28 six key points exceed the limit",
    items: girne(),
    out: {
      summary: GOOD,
      keyPoints: Array.from({ length: 6 }, (_, i) => ({ text: `Nokta ${i + 1}`, evidence: ["0"] })),
    },
    expectPost: ["size"],
  },
];

function pre(c: Case): "ok" | string {
  const g1 = gateSource(c.items);
  if (!g1.verdict.ok) return g1.verdict.reason ?? "gate";
  const facts = {
    sensitiveClass: c.story?.sensitiveClass ?? null,
    electionPolitical: c.story?.electionPolitical ?? false,
    sourceCount: new Set(c.items.map((i) => i.sourceId)).size,
    firstPublishedAt: "2026-11-26T08:00:00Z",
    now: NOW,
  };
  const v = [
    gateTopic(g1.kept, facts),
    gateElection(g1.kept, facts, c.election ?? false),
    gateEvidence(g1.kept),
  ].find((x) => !x.ok);
  return v ? (v.reason ?? "gate") : "ok";
}

describe("golden set (Turkish KKTC stories)", () => {
  it("has at least 20 cases", () => expect(cases.length).toBeGreaterThanOrEqual(20));
  it.each(cases)("$name", (c) => {
    const p = pre(c);
    if (c.expectPre) expect(p).toBe(c.expectPre);
    if (!c.expectPost) return;
    expect(p).toBe("ok");
    const kept = gateSource(c.items).kept;
    const first = kept[0] as GateItem;
    const out: GenOutput = {
      headline: null,
      summary: GOOD,
      keyPoints: [{ text: "Çalışma cuma gününe kadar sürecek", evidence: [first.shortId] }],
      ...c.out,
    };
    out.keyPoints = out.keyPoints.map((k) => ({
      ...k,
      evidence: k.evidence.map((e) => (e === "0" ? first.shortId : e)),
    }));
    const r = runOutputGates(out, {
      items: kept,
      originalTitle: first.title,
      contestedTerms: TERMS,
      mode: "llm",
    });
    if (c.expectPost === "ok") expect(r.failed).toEqual([]);
    else for (const g of c.expectPost) expect(r.failed, r.details.join(" | ")).toContain(g);
    if (c.headlineOk !== undefined) expect(r.headlineOk).toBe(c.headlineOk);
  });
});
