import { describe, expect, it } from "vitest";
import { aiStatus, setDefaultOn, setSourceOptOut } from "../../src/modules/ai/backlog";
import { ownerDefaultSkip, ownerDefaults, withOwnerDefault } from "../../src/modules/ai/defaults";
import { ensureStoryAi } from "../../src/modules/ai/pipeline";
import { fakeProvider, GIRNE, goodStory, makeDeps } from "./helpers";

const lic = (over: Record<string, unknown> = {}) =>
  ({
    reuse: "snippet+link",
    aiProcessing: "none",
    tdmReservation: false,
    noSnippet: false,
    botChallenged: false,
    contentSignal: { aiTrain: null, search: null, aiInput: null },
    ...over,
  }) as never;
const on = { on: true, optOut: new Set<string>() };
const src = { id: "s1", status: "active" };

describe("owner default: AI on where policy allows", () => {
  it("applies to snippet+link / none sources without reservations", () => {
    expect(ownerDefaultSkip({ license: lic() }, src, on)).toBeNull();
    expect(withOwnerDefault(lic(), src, on)).toMatchObject({
      reuse: "snippet+ai+link",
      aiProcessing: "excerpt",
    });
  });
  it.each([
    ["link-only", { reuse: "link-only" }, "link-only"],
    ["forbidden", { reuse: "forbidden" }, "link-only"],
    ["TDM reservation", { tdmReservation: true }, "reservation"],
    [
      "Content-Signal ai-input=no",
      { contentSignal: { aiTrain: null, search: null, aiInput: false } },
      "reservation",
    ],
    [
      "Content-Signal ai-train=no",
      { contentSignal: { aiTrain: false, search: null, aiInput: null } },
      "reservation",
    ],
    ["noSnippet", { noSnippet: true }, "no-snippet"],
    ["bot challenged", { botChallenged: true }, "bot-challenged"],
  ])("never applies to %s", (_n, over, why) => {
    expect(ownerDefaultSkip({ license: lic(over) }, src, on)).toBe(why);
    expect(withOwnerDefault(lic(over), src, on)).toMatchObject({
      reuse: (over as { reuse?: string }).reuse ?? "snippet+link",
      aiProcessing: "none",
    });
  });
  it("never applies to taken-down or opted-out sources, nor when switched off", () => {
    expect(ownerDefaultSkip({ license: lic() }, { id: "s1", status: "taken_down" }, on)).toBe("taken-down");
    expect(ownerDefaultSkip({ license: lic() }, src, { on: true, optOut: new Set(["s1"]) })).toBe(
      "opted-out",
    );
    expect(ownerDefaultSkip({ license: lic() }, src, { on: false, optOut: new Set() })).toBe("default-off");
  });
  it("leaves explicit settings alone (already AI-enabled stays, article-text stays)", () => {
    const l = lic({ reuse: "snippet+ai+link", aiProcessing: "article-text" });
    expect(withOwnerDefault(l, src, on)).toBe(l);
  });
});

describe("owner default in the pipeline (reversible, logged)", () => {
  const strip = (deps: Awaited<ReturnType<typeof makeDeps>>) =>
    deps.db.sqlite.exec("UPDATE sources SET reuse='snippet+link', ai_processing='none'");

  it("catalog sources (snippet+link/none) reach the model by default", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider });
    strip(deps);
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.state).toBe("ok");
    expect(provider.calls).toHaveLength(1);
  });
  it("switching the default off (admin) restores the strict catalog behaviour and re-keys the cache", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider });
    strip(deps);
    setDefaultOn(deps, false, "admin", "test");
    const r = await ensureStoryAi(deps, GIRNE, { onDemand: true });
    expect(r.reason).toBe("source_policy");
    expect(provider.calls).toHaveLength(0);
    const log = deps.db.sqlite.prepare("SELECT action FROM moderation_log WHERE action LIKE 'ai.%'").all();
    expect(log).toEqual([{ action: "ai.default_off" }]);
    setDefaultOn(deps, true, "admin");
    expect((await ensureStoryAi(deps, GIRNE, { onDemand: true })).state).toBe("ok");
  });
  it("env ADA_AI_DEFAULT_ON=false is honoured until the admin overrides", async () => {
    const deps = await makeDeps({
      provider: fakeProvider((r) => goodStory(r)),
      env: { ADA_AI_DEFAULT_ON: false },
    });
    strip(deps);
    expect(ownerDefaults(deps).on).toBe(false);
    expect((await ensureStoryAi(deps, GIRNE, { onDemand: true })).reason).toBe("source_policy");
    setDefaultOn(deps, true, "admin");
    expect(ownerDefaults(deps).on).toBe(true);
  });
  it("link-only sources and publisher reservations stay off even with the default on", async () => {
    const provider = fakeProvider((r) => goodStory(r));
    const deps = await makeDeps({ provider });
    deps.db.sqlite.exec(
      "UPDATE sources SET reuse='link-only', ai_processing='none', config=json_set(config,'$.license.reuse','link-only')",
    );
    expect((await ensureStoryAi(deps, GIRNE, { onDemand: true })).reason).toBe("source_policy");
    const deps2 = await makeDeps({ provider });
    strip(deps2);
    deps2.db.sqlite.exec(
      "UPDATE sources SET config = json_set(config, '$.license.tdmReservation', json('true'))",
    );
    expect((await ensureStoryAi(deps2, GIRNE, { onDemand: true })).reason).toBe("source_policy");
    expect(provider.calls).toHaveLength(0);
  });
  it("per-source opt-out removes only that source", async () => {
    const deps = await makeDeps({ provider: fakeProvider((r) => goodStory(r)) });
    strip(deps);
    const ids = (
      deps.db.sqlite
        .prepare(
          "SELECT DISTINCT a.source_id AS id FROM articles a JOIN story_articles sa ON sa.article_id=a.id JOIN stories s ON s.id=sa.story_id WHERE s.short_id=?",
        )
        .all(GIRNE) as { id: string }[]
    ).map((x) => x.id);
    for (const id of ids) setSourceOptOut(deps, id, true, "admin");
    expect((await ensureStoryAi(deps, GIRNE, { onDemand: true })).reason).toBe("source_policy");
    expect(ownerDefaults(deps).optOut.size).toBe(ids.length);
    setSourceOptOut(deps, ids[0] as string, false, "admin");
    expect(ownerDefaults(deps).optOut.size).toBe(ids.length - 1);
  });
  it("status shows how many sources the default covers and which are restricted", async () => {
    const deps = await makeDeps();
    strip(deps);
    deps.db.sqlite.exec(
      "UPDATE sources SET config=json_set(config,'$.license.tdmReservation',json('true')) WHERE id=(SELECT id FROM sources LIMIT 1)",
    );
    const st = await aiStatus(deps);
    expect(st.eligibleSources.defaultOn).toBe(st.eligibleSources.total - 1);
    expect(st.eligibleSources.restricted).toHaveLength(1);
    expect(st.eligibleSources.restricted[0]?.reason).toBe("reservation");
  });
});
