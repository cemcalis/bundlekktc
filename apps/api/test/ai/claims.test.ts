import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { claimPass } from "../../src/modules/ai/claimpass";
import {
  buildClaimCorpus,
  type ClaimInput,
  checkClaim,
  checkReasons,
  checkTexts,
  dropReasons,
  splitClaims,
  stripAttribution,
} from "../../src/modules/ai/claims";
import { cleanExcerpt } from "../../src/modules/ai/sanitize";
import { foldedTokens } from "../../src/modules/ai/text";
import type { LlmRequest, LlmResult } from "../../src/modules/ai/types";

interface Defect {
  field: string;
  span: string;
  type: string;
  severity: "major" | "minor";
  catchable: "lex" | "llm" | "coherence" | "no";
}
interface Case {
  id: string;
  originalTitle: string;
  items: { shortId: string; sourceId: string; sourceName: string; title: string; excerpt: string }[];
  output: { headline: string | null; summary: string; why: string | null; keyPoints: string[] };
  defects: Defect[];
  verdict: "good" | "bad";
}
const fx = JSON.parse(readFileSync(join(__dirname, "fixtures/regression-set.json"), "utf8")) as {
  cases: Case[];
};

const norm = (s: string) => foldedTokens(s).filter((t) => t.length > 2);
function matches(claim: string, span: string): boolean {
  const a = [...new Set(norm(claim))];
  const b = norm(span);
  if (!b.length) return false;
  return b.filter((x) => a.some((y) => y === x || y.slice(0, 5) === x.slice(0, 5))).length / b.length >= 0.5;
}

/** The measurement reported in docs/LOCAL-AI.md section 7 (cheap lexical half only; the entailment half needs a model). */
export function measureLexical(): {
  defects: number;
  dropCaught: number;
  routed: number;
  cleanClaims: number;
  falseDrops: number;
  goodCases: number;
  goodCasesWithDrop: number;
  routedClean: number;
} {
  let defects = 0;
  let dropCaught = 0;
  let routed = 0;
  let cleanClaims = 0;
  let falseDrops = 0;
  let goodCases = 0;
  let goodCasesWithDrop = 0;
  let routedClean = 0;
  for (const c of fx.cases) {
    const o = c.output;
    const inputs: ClaimInput[] = [
      { field: "summary", text: o.summary },
      ...(o.why ? [{ field: "why", text: o.why } as ClaimInput] : []),
      ...o.keyPoints.map((k, i) => ({ field: "keyPoint", index: i, text: k }) as ClaimInput),
    ];
    const all = checkTexts(inputs, c.items).flatMap((r) => r.verdicts.map((v) => ({ r, v })));
    const hit = new Set<number>();
    for (const d of c.defects.filter((x) => x.field !== "headline")) {
      defects++;
      const m = all
        .map((x, i) => ({ x, i }))
        .filter(
          ({ x }) =>
            matches(x.v.text, d.span) &&
            (d.field === "keyPoint"
              ? x.r.field === "keyPoint"
              : d.field === "why"
                ? x.r.field === "why"
                : x.r.field !== "why"),
        );
      for (const { i } of m) hit.add(i);
      if (m.some(({ x }) => dropReasons(x.v).length > 0)) dropCaught++;
      else if (m.some(({ x }) => checkReasons(x.v).length > 0 || x.v.risky)) routed++;
    }
    if (c.verdict === "good") goodCases++;
    let caseDrop = false;
    all.forEach(({ v }, i) => {
      if (hit.has(i)) return;
      cleanClaims++;
      if (dropReasons(v).length > 0) {
        falseDrops++;
        caseDrop = true;
      } else if (checkReasons(v).length > 0 || v.risky) routedClean++;
    });
    if (c.verdict === "good" && caseDrop) goodCasesWithDrop++;
  }
  return { defects, dropCaught, routed, cleanClaims, falseDrops, goodCases, goodCasesWithDrop, routedClean };
}

describe("regression set: cheap claim checks", () => {
  it("never drops a faithful claim and catches half of the known defects without a model", () => {
    const m = measureLexical();
    expect(m.defects).toBeGreaterThanOrEqual(38);
    // every defect that is not a fluency or usefulness issue is either dropped or sent to the entailment pass
    expect(m.dropCaught).toBeGreaterThanOrEqual(18);
    expect(m.dropCaught + m.routed).toBeGreaterThanOrEqual(28);
    // false-reject rate on claims that are not part of a labelled defect
    expect(m.falseDrops / m.cleanClaims).toBeLessThanOrEqual(0.01);
    expect(m.goodCasesWithDrop).toBe(0);
    // the entailment pass sees a minority of the clean claims (cost control)
    expect(m.routedClean / m.cleanClaims).toBeLessThanOrEqual(0.4);
  });

  it("fixture integrity: every case has sources, an output and consistent verdicts", () => {
    expect(fx.cases.length).toBe(51);
    for (const c of fx.cases) {
      expect(c.items.length).toBeGreaterThan(0);
      expect(c.output.summary.length).toBeGreaterThan(10);
      expect(c.verdict === "bad").toBe(c.defects.some((d) => d.severity === "major"));
    }
  });
});

const items = [
  {
    sourceName: "Haberler.com",
    title: "Komisyonun ilk toplantısı 4 Aralık'ta yapılacak",
    excerpt:
      "TBMM'de kurulacak komisyon, şiddetli kış koşulları nedeniyle çalışmalarına en az iki hafta ara verecek. Bakanlık yetkilisi görüşmelerin sürdüğünü söyledi.",
  },
  {
    sourceName: "Sözcü",
    title: "Meclis'te komisyon kurulacak",
    excerpt: "Komisyonun üye sayısı 19 olacak ve üyeler partilere göre dağıtılacak.",
  },
];

describe("single rules", () => {
  const corpus = buildClaimCorpus(items);
  const run = (t: string) => checkClaim(t, corpus, { field: "summary" });
  it("past tense for a verb the sources only use in the future is a drop", () => {
    const v = run("TBMM'de komisyon kuruldu.");
    expect(dropReasons(v).map((p) => p.kind)).toContain("tense");
  });
  it("a lost qualifier is a drop (şiddetli, en az)", () => {
    expect(
      dropReasons(run("Komisyon kış koşulları nedeniyle çalışmalarına iki hafta ara verecek.")).map(
        (p) => p.kind,
      ),
    ).toContain("qualifier");
  });
  it("invented intent is a drop; a source verb is fine", () => {
    expect(
      dropReasons(run("Komisyon yeni bir sistemle başa çıkmaya karar verdi.")).map((p) => p.kind),
    ).toContain("intent");
    expect(dropReasons(run("Komisyonun üye sayısı 19 olacak.")).length).toBe(0);
  });
  it("a sentence about the article itself is a drop", () => {
    expect(dropReasons(run("Bu gelişme ilk kez Sözcü haberinde yer aldı.")).map((p) => p.kind)).toContain(
      "meta",
    );
  });
  it("a statement credited to an outlet whose items do not say it is a drop", () => {
    const v = run("Sözcü'ye göre bakanlık yetkilisi görüşmelerin sürdüğünü söyledi.");
    expect(dropReasons(v).map((p) => p.kind)).toContain("misattributed");
    expect(
      dropReasons(run("Haberler.com'a göre bakanlık yetkilisi görüşmelerin sürdüğünü söyledi.")).length,
    ).toBe(0);
  });
  it("English sources switch the vocabulary rules off and route risky claims to the entailment pass", () => {
    const en = buildClaimCorpus([
      {
        sourceName: "Cyprus Mail",
        title: "Education minister says the system will not be extended",
        excerpt:
          "The minister said on Wednesday that the ministry would adhere to its timetable for the changes.",
      },
    ]);
    const v = checkClaim("Bakan, değişiklikler için zaman çizelgesine uyulacağını söyledi.", en, {
      field: "summary",
    });
    expect(dropReasons(v)).toEqual([]);
  });
  it("splits claims and strips the attribution lead-in", () => {
    expect(splitClaims("Birinci olay oldu; ikincisi de. Üçüncü cümle burada.").length).toBe(3);
    expect(stripAttribution("Haberler.com'a göre Bakan açıklama yaptı.")).toBe("Bakan açıklama yaptı.");
    expect(stripAttribution("Akşam ve Haberler.com haberlerine göre: DMM yalanladı.")).toBe("DMM yalanladı.");
  });
});

describe("excerpt hygiene", () => {
  it("removes feed footers and read-more stubs, never title words", () => {
    expect(
      cleanExcerpt(
        "Ticaret Bakanlığı sistemi 1 Aralık'ta devreye aldı. Tapu devirlerinde parayı havuz hesabında tutan sistem başladı haberi ilk önce Teknoblog üzerinde yayımlandı.",
      ),
    ).toBe("Ticaret Bakanlığı sistemi 1 Aralık'ta devreye aldı.");
    expect(cleanExcerpt("Sezonun yapımı bu akşam başlıyor. Devamı için tıklayınız")).toBe(
      "Sezonun yapımı bu akşam başlıyor.",
    );
  });
});

describe("claim pass", () => {
  const out = {
    headline: null,
    summary:
      "Haberler.com'a göre komisyonun ilk toplantısı 4 Aralık'ta yapılacak. Komisyon yeni bir sistemle başa çıkmaya karar verdi.",
    why: "Sözcü'ye göre komisyonun üye sayısı 19 olacak.",
    keyPoints: [
      { text: "İlk toplantı 4 Aralık'ta yapılacak", evidence: ["a"] },
      { text: "Komisyon kuruldu", evidence: ["a"] },
    ],
    synthesis: null,
  };
  const payloadItems = items.map((i, n) => ({
    ...i,
    articleId: `x${n}`,
    shortId: `s${n}`,
    sourceId: i.sourceName,
    publishedAt: "2026-12-01T00:00:00Z",
  }));
  const fake = (supported: (text: string) => boolean) => {
    const calls: LlmRequest[] = [];
    const call = async (req: LlmRequest): Promise<LlmResult> => {
      calls.push(req);
      const claims =
        (req.payload as { entail?: { claims: { id: number; text: string }[] } }).entail?.claims ?? [];
      return {
        data: {
          results: claims.map((c) => ({
            id: c.id,
            evidence: supported(c.text)
              ? "Komisyonun üye sayısı 19 olacak ve üyeler partilere göre dağıtılacak."
              : null,
            supported: supported(c.text),
            unsupported: supported(c.text) ? null : "x",
          })),
        },
        usage: { tokensIn: 0, tokensOut: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
        costUsd: 0,
        model: "fake",
        latencyMs: 5,
      };
    };
    return { calls, call };
  };
  it("drops lexical failures without a model call and keeps supported claims", async () => {
    const f = fake(() => true);
    const r = await claimPass(out, {
      items,
      payloadItems,
      call: f.call,
      priority: "normal",
      leadShortId: "s0",
      entail: true,
    });
    expect(r.out.summary).toBe("Haberler.com'a göre komisyonun ilk toplantısı 4 Aralık'ta yapılacak.");
    expect(r.out.keyPoints.map((k) => k.text)).toEqual(["İlk toplantı 4 Aralık'ta yapılacak"]);
    expect(r.out.why).toBe("Sözcü'ye göre komisyonun üye sayısı 19 olacak.");
    expect(r.dropped.map((d) => d.by)).toContain("intent");
    expect(r.failedCore).toBe(false);
    // the only entailment call carries the why and the risky claims, never the dropped ones
    expect(f.calls.length).toBe(1);
  });
  it("an unsupported why is dropped by the checker, and without a checker it is never kept", async () => {
    const no = fake((t) => !t.includes("19"));
    const r = await claimPass(out, {
      items,
      payloadItems,
      call: no.call,
      priority: "normal",
      leadShortId: "s0",
      entail: true,
    });
    expect(r.out.why).toBeNull();
    const off = fake(() => true);
    const r2 = await claimPass(out, {
      items,
      payloadItems,
      call: off.call,
      priority: "normal",
      leadShortId: "s0",
      entail: false,
    });
    expect(r2.out.why).toBeNull();
    expect(off.calls.length).toBe(0);
  });
  it("fails the core when the summary has no sentence left", async () => {
    const f = fake(() => true);
    const r = await claimPass(
      { ...out, summary: "Komisyon yeni bir sistemle başa çıkmaya karar verdi." },
      { items, payloadItems, call: f.call, priority: "normal", leadShortId: "s0", entail: true },
    );
    expect(r.failedCore).toBe(true);
  });
  it("quote-then-judge: a 'supported' verdict with an invented quote does not count", async () => {
    const call = async (req: LlmRequest): Promise<LlmResult> => {
      const claims = (req.payload as { entail?: { claims: { id: number }[] } }).entail?.claims ?? [];
      return {
        data: {
          results: claims.map((c) => ({
            id: c.id,
            evidence: "Bakan yarın istifa edecek ve parti dağılacak.",
            supported: true,
            unsupported: null,
          })),
        },
        usage: { tokensIn: 0, tokensOut: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
        costUsd: 0,
        model: "fake",
        latencyMs: 1,
      };
    };
    const r = await claimPass(out, {
      items,
      payloadItems,
      call,
      priority: "normal",
      leadShortId: "s0",
      entail: true,
    });
    expect(r.out.why).toBeNull();
    expect(r.dropped.find((d) => d.field === "why")?.detail).toMatch(/quote not found/);
  });
  it("a checker outage keeps lexical results and drops only the why", async () => {
    const r = await claimPass(out, {
      items,
      payloadItems,
      call: async () => {
        throw new Error("down");
      },
      priority: "normal",
      leadShortId: "s0",
      entail: true,
    });
    expect(r.out.why).toBeNull();
    expect(r.out.summary).toContain("4 Aralık");
  });
});
