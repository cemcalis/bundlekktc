import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { evaluateStory, getRules, loadStory, type PushRules } from "../../src/modules/push";
import { makePushEnv, type PushEnv, shapeStory, threeSourceStory } from "./helpers";

let env: PushEnv;
let id: string;
beforeEach(async () => {
  env = await makePushEnv({ enabled: true });
  id = threeSourceStory(env);
});
afterEach(() => env.close());

const verdict = (rules: PushRules = getRules(env.deps), election = false) => {
  const info = loadStory(env.deps, id);
  if (!info) throw new Error("story");
  return evaluateStory(env.deps, info, rules, election);
};

describe("rule based breaking detection", () => {
  it("three sources inside the window with enough weight is breaking (multi-source)", () => {
    shapeStory(env, id, [{ minAgo: 25 }, { minAgo: 15, weight: 0.6 }, { minAgo: 5, weight: 0.7 }]);
    const v = verdict();
    expect(v.tier).toBe("breaking");
    expect(v.triggers).toContain("multi-source");
    expect(v.signals).toMatchObject({ windowSources: 3, sources: 3 });
  });

  it("two sources are not enough, unless one is a strong agency (authority)", () => {
    shapeStory(env, id, [{ minAgo: 8 }, { minAgo: 3 }]);
    expect(verdict().tier).toBeNull();
    shapeStory(env, id, [{ minAgo: 8, weight: 0.95, kind: "agency" }, { minAgo: 3 }]);
    expect(verdict().triggers).toContain("authority");
    expect(verdict().tier).toBe("breaking");
  });

  it("a keyword lowers the requirement to keywordMinSources (diacritics folded)", () => {
    shapeStory(env, id, [{ minAgo: 8 }, { minAgo: 3 }]);
    env.db.sqlite
      .prepare("UPDATE stories SET original_title = ?, neutral_title = NULL WHERE id = ?")
      .run("Girne’de büyük YANGIN", id);
    const v = verdict();
    expect(v.triggers.some((t) => t.startsWith("keyword:yangin"))).toBe(true);
    expect(v.tier).toBe("breaking");
    expect(verdict(updateRulesCopy({ breaking: { keywords: [] } })).tier).toBeNull();
  });

  it("velocity: many sources within a few minutes is breaking on its own", () => {
    shapeStory(env, id, [{ minAgo: 4 }, { minAgo: 3, weight: 0.3 }, { minAgo: 2, weight: 0.3 }]);
    expect(verdict().tier).toBeNull(); // weight sum 1.3 < 1.8, 3 sources < velocity 4
    const rules = updateRulesCopy({ breaking: { velocitySources: 3, velocityWindowMin: 10 } });
    expect(verdict(rules).triggers).toContain("velocity");
  });

  it("the rank module's flag counts when useRankFlag is on and two allowed sources exist", () => {
    shapeStory(env, id, [{ minAgo: 80 }, { minAgo: 60 }], { is_breaking: 1 });
    expect(verdict(undefined).triggers).toContain("rank-flag");
    expect(verdict(updateRulesCopy({ breaking: { useRankFlag: false } })).tier).toBeNull();
  });

  it("source deny list removes a source from every count; allowOnly restricts to the list", () => {
    shapeStory(env, id, [{ minAgo: 25 }, { minAgo: 15 }, { minAgo: 5 }]);
    const srcIds = (
      env.db.sqlite
        .prepare(
          "SELECT DISTINCT a.source_id AS s FROM story_articles sa JOIN articles a ON a.id = sa.article_id WHERE sa.story_id = ?",
        )
        .all(id) as { s: string }[]
    ).map((r) => r.s);
    expect(verdict().tier).toBe("breaking");
    expect(verdict(updateRulesCopy({ sources: { deny: [srcIds[0] as string] } })).tier).toBeNull();
    expect(verdict(updateRulesCopy({ sources: { allowOnly: [srcIds[0] as string] } })).blocked).toEqual(
      expect.not.arrayContaining(["no-allowed-source"]),
    );
    expect(verdict(updateRulesCopy({ sources: { allowOnly: ["nobody"] } })).blocked).toContain(
      "no-allowed-source",
    );
  });

  it("category, region and topic rules block with a reason", () => {
    shapeStory(env, id, [{ minAgo: 25 }, { minAgo: 15 }, { minAgo: 5 }]);
    const cat = (
      env.db.sqlite.prepare("SELECT category FROM stories WHERE id = ?").get(id) as { category: string }
    ).category;
    expect(verdict(updateRulesCopy({ categories: { [cat]: false } })).blocked).toContain(`category:${cat}`);
    expect(verdict(updateRulesCopy({ breaking: { regions: ["tr"] } })).blocked).toContain("region:kktc");
    expect(verdict(updateRulesCopy({ topics: { allowOnly: ["no-such-topic"] } })).blocked).toContain(
      "topic-not-allowed",
    );
  });

  it("stale stories are never pushed (maxAgeHours) and the legal gate always applies", () => {
    shapeStory(env, id, [{ minAgo: 400 }, { minAgo: 390 }, { minAgo: 380 }]);
    expect(verdict().blocked).toContain("too-old");
    shapeStory(env, id, [{ minAgo: 25 }, { minAgo: 15 }, { minAgo: 5 }], {
      sensitive_class: "crime-private",
    });
    expect(verdict().tier).toBeNull();
    expect(verdict().blocked.some((b) => b.startsWith("sensitive:"))).toBe(true);
    shapeStory(env, id, [{ minAgo: 25 }, { minAgo: 15 }, { minAgo: 5 }], { election_political: 1 });
    expect(verdict().blocked).toContain("election-political");
  });

  it("election mode behaviour: pause-auto blocks everything, official-only needs an agency/official source", () => {
    shapeStory(env, id, [{ minAgo: 25 }, { minAgo: 15 }, { minAgo: 5 }]);
    expect(verdict(updateRulesCopy({ electionMode: "normal" }), true).tier).toBe("breaking");
    expect(verdict(updateRulesCopy({ electionMode: "pause-auto" }), true).blocked).toContain(
      "election-paused",
    );
    expect(verdict(updateRulesCopy({ electionMode: "official-only" }), true).blocked).toContain(
      "election-official-only",
    );
    shapeStory(env, id, [{ minAgo: 25, kind: "agency", weight: 0.9 }, { minAgo: 15 }, { minAgo: 5 }]);
    expect(verdict(updateRulesCopy({ electionMode: "official-only" }), true).tier).toBe("breaking");
    // outside election mode the setting is inert
    expect(verdict(updateRulesCopy({ electionMode: "pause-auto" }), false).tier).toBe("breaking");
  });

  it("important tier: enough sources and heat but no breaking trigger", () => {
    shapeStory(env, id, [{ minAgo: 200 }, { minAgo: 120 }, { minAgo: 20 }], { heat: 60 });
    const rules = updateRulesCopy({ breaking: { enabled: false } });
    const v = verdict(rules);
    expect(v.tier).toBe("important");
    env.db.sqlite.prepare("UPDATE stories SET heat = 5 WHERE id = ?").run(id);
    expect(verdict(rules).tier).toBeNull();
  });

  function updateRulesCopy(patch: Record<string, unknown>): PushRules {
    // evaluate against a patched copy without persisting
    const base = getRules(env.deps) as unknown as Record<string, unknown>;
    const merged = structuredClone(base);
    for (const [k, v] of Object.entries(patch)) {
      merged[k] =
        typeof v === "object" && v !== null && !Array.isArray(v)
          ? { ...(base[k] as object), ...(v as object) }
          : v;
    }
    return merged as unknown as PushRules;
  }
});
