import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  defaultRules,
  getPause,
  getRules,
  isPaused,
  PushRulesSchema,
  resetRules,
  setPause,
  updateRules,
} from "../../src/modules/push";
import { makePushEnv, type PushEnv } from "./helpers";

let env: PushEnv;
beforeEach(async () => {
  env = await makePushEnv({ enabled: true });
});
afterEach(() => env.close());

describe("push rules store", () => {
  it("starts from conservative defaults", () => {
    const r = getRules(env.deps);
    expect(r).toEqual(defaultRules());
    expect(r.breaking.minSources).toBe(3);
    expect(r.approval.enabled).toBe(false);
    expect(r.categories.magazin).toBe(false);
    expect(r.categories.gundem).toBe(true);
    expect(r.electionMode).toBe("normal");
    expect(r.calmRewrite).toBe(true);
  });

  it("deep-merges patches: siblings stay, arrays and scalars are replaced", () => {
    updateRules(env.deps, { breaking: { minSources: 2 }, sources: { deny: ["x"] } });
    const r = updateRules(env.deps, { breaking: { windowMin: 45 }, sources: { deny: ["y", "z"] } });
    expect(r.breaking.minSources).toBe(2);
    expect(r.breaking.windowMin).toBe(45);
    expect(r.sources.deny).toEqual(["y", "z"]);
    expect(getRules(env.deps).breaking.minSources).toBe(2);
  });

  it("rejects invalid values without touching what is stored", () => {
    updateRules(env.deps, { limits: { maxPerHour: 6 } });
    expect(() => updateRules(env.deps, { breaking: { minSources: 0 } })).toThrow();
    expect(() => updateRules(env.deps, { approval: { autoSendSec: 3 } })).toThrow();
    expect(() => updateRules(env.deps, { quietHours: { from: "25:00" } })).toThrow();
    expect(getRules(env.deps).limits.maxPerHour).toBe(6);
  });

  it("falls back to defaults when the stored document is corrupt", () => {
    env.db.sqlite
      .prepare("INSERT INTO settings (key, value, updated_at) VALUES ('push.rules', ?, 'x')")
      .run(JSON.stringify({ breaking: { minSources: "many" } }));
    expect(getRules(env.deps)).toEqual(defaultRules());
  });

  it("resets to defaults", () => {
    updateRules(env.deps, { autoEnabled: false });
    expect(getRules(env.deps).autoEnabled).toBe(false);
    expect(resetRules(env.deps)).toEqual(defaultRules());
    expect(getRules(env.deps).autoEnabled).toBe(true);
  });

  it("kill switch keeps who/why/when", () => {
    expect(isPaused(env.deps)).toBe(false);
    setPause(env.deps, true, "admin", "yanlış alarm");
    expect(getPause(env.deps)).toMatchObject({ paused: true, reason: "yanlış alarm", by: "admin" });
    setPause(env.deps, false, "admin", null);
    expect(getPause(env.deps)).toMatchObject({ paused: false, reason: null });
  });

  it("schema defaults are complete on their own", () => {
    expect(PushRulesSchema.parse({}).breaking.keywords.length).toBeGreaterThan(5);
  });
});
