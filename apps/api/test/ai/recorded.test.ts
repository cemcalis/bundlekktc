import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { type GateItem, runOutputGates } from "../../src/modules/ai/gates";
import type { StoryGen } from "../../src/modules/ai/types";
import { loadContestedTerms } from "../../src/modules/content/terms";

interface Fixture {
  cases: {
    id: string;
    originalTitle: string;
    items: { shortId: string; sourceName: string; title: string; excerpt: string }[];
    outputs: { name: string; expect: string; data: StoryGen }[];
  }[];
}
const fx = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures/local-outputs.json"), "utf8"),
) as Fixture;
const terms = loadContestedTerms();

describe("recorded / curated model outputs vs the gates (real-cluster inputs)", () => {
  for (const c of fx.cases) {
    const items = c.items.map(
      (i): GateItem => ({
        ...i,
        articleId: i.shortId,
        sourceId: i.sourceName,
        publishedAt: "2026-12-02T08:00:00Z",
        aiAllowed: true,
        excerptAllowed: true,
        sensitiveClass: null,
        electionPolitical: false,
      }),
    );
    for (const o of c.outputs) {
      it(`${c.id} / ${o.name} -> ${o.expect}`, () => {
        const r = runOutputGates(o.data, {
          items,
          originalTitle: c.originalTitle,
          contestedTerms: terms,
          mode: "llm",
        });
        if (o.expect === "ok") {
          expect(r.details).toEqual([]);
          expect(r.ok).toBe(true);
        } else if (o.expect === "ok-headline-rejected") {
          expect(r.ok).toBe(true);
          expect(r.headlineOk).toBe(false);
        } else {
          const gate = o.expect.replace("gate:", "");
          expect(r.ok, r.details.join(" | ")).toBe(false);
          expect(r.failed).toContain(gate);
        }
      });
    }
  }
});
