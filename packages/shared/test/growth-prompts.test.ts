import { describe, expect, it } from "vitest";
import {
  decidePrompt,
  emptyGrowthState,
  type PromptContext,
  parseGrowthState,
  recordAccept,
  recordDismiss,
  recordRead,
  recordSave,
  recordShown,
  recordVisit,
  variantFor,
} from "../src";

const DAY = 86_400_000;
const T0 = Date.parse("2026-12-08T09:00:00Z");
const app: PromptContext = { platform: "ios", native: true, surface: "home", trigger: "visit", seed: "dev1" };
const warm = () => recordVisit(recordVisit(emptyGrowthState(T0), T0), T0 + 2 * DAY);

describe("decidePrompt", () => {
  it("stays quiet on the first visit and invites on the second", () => {
    expect(decidePrompt(recordVisit(emptyGrowthState(T0), T0), app, T0)).toBeNull();
    expect(decidePrompt(warm(), app, T0 + 2 * DAY)?.id).toBe("widget");
  });
  it("counts one visit per 30 quiet minutes", () => {
    let s = recordVisit(emptyGrowthState(T0), T0);
    s = recordVisit(s, T0 + 60_000);
    expect(s.visits).toBe(1);
  });
  it("widget after the third read, account after a save", () => {
    let s = emptyGrowthState(T0);
    for (let i = 0; i < 3; i++) s = recordRead(s);
    expect(decidePrompt(s, { ...app, trigger: "read" }, T0)?.id).toBe("widget");
    s = recordSave(emptyGrowthState(T0));
    const d = decidePrompt(s, { ...app, trigger: "save" }, T0);
    expect(d?.id).toBe("account");
    expect(d?.placement).toBe("sheet");
  });
  it("max one per session", () => {
    expect(decidePrompt(warm(), { ...app, sessionShown: true }, T0 + 2 * DAY)).toBeNull();
  });
  it("never on legal, 404, admin or onboarding", () => {
    for (const surface of ["legal", "notfound", "admin", "onboarding"] as const)
      expect(decidePrompt(warm(), { ...app, surface }, T0 + 2 * DAY)).toBeNull();
  });
  it("never over a story's first screen (a user action gets a small note)", () => {
    const story = { ...app, surface: "story" as const, trigger: "read" as const };
    expect(decidePrompt(warm(), story, T0 + 2 * DAY)).toBeNull();
    expect(decidePrompt(warm(), { ...story, pastFirstScreen: true }, T0 + 2 * DAY)?.placement).toBe("banner");
    const saved = decidePrompt(recordSave(warm()), { ...story, trigger: "save" }, T0 + 2 * DAY);
    expect(saved?.placement).toBe("note");
  });
  it("Kolay mode: only a calm note", () => {
    expect(decidePrompt(warm(), { ...app, easy: true }, T0 + 2 * DAY)?.placement).toBe("note");
    const story = { ...app, easy: true, surface: "story" as const, trigger: "read" as const };
    expect(decidePrompt(warm(), story, T0 + 2 * DAY)?.placement).toBe("note");
  });
  it("backoff 3, 7, 21 days, never after five dismissals", () => {
    let s = warm();
    let t = T0 + 2 * DAY;
    for (const wait of [3, 7, 21]) {
      s = recordDismiss(recordShown(s, "widget", t), "widget", t);
      expect(decidePrompt(s, app, t + wait * DAY - 1000)).toBeNull();
      t += wait * DAY + 1000;
      expect(decidePrompt(s, app, t)?.id).toBe("widget");
    }
    s = recordDismiss(recordDismiss(s, "widget", t), "widget", t);
    expect(decidePrompt(s, app, t + 400 * DAY)).toBeNull();
  });
  it("one tap on never is permanent; accept rests 30 days", () => {
    const s = recordDismiss(warm(), "widget", T0, true);
    expect(decidePrompt(s, app, T0 + 500 * DAY)).toBeNull();
    const a = recordAccept(warm(), "widget", T0);
    expect(decidePrompt(a, app, T0 + 29 * DAY)).toBeNull();
    expect(decidePrompt(a, app, T0 + 31 * DAY)?.id).toBe("widget");
  });
  it("24 h between prompts, except right after a user action", () => {
    const s = recordShown(warm(), "widget", T0 + 2 * DAY);
    expect(decidePrompt(s, { ...app, surface: "saved" }, T0 + 2 * DAY + 3_600_000)).toBeNull();
    expect(decidePrompt(recordSave(s), { ...app, trigger: "save" }, T0 + 2 * DAY + 3_600_000)?.id).toBe(
      "account",
    );
  });
  it("signed-in users never see the account prompt; installed PWAs never see install", () => {
    const s = recordSave(warm());
    expect(
      decidePrompt(s, { ...app, trigger: "save", signedIn: true, native: false, platform: "web" }, T0),
    ).toBeNull();
    const web: PromptContext = {
      platform: "web",
      surface: "home",
      trigger: "visit",
      canInstall: true,
      signedIn: true,
    };
    expect(decidePrompt(warm(), web, T0 + 2 * DAY)?.method).toBe("prompt");
    expect(decidePrompt(warm(), { ...web, standalone: true }, T0 + 2 * DAY)).toBeNull();
    expect(decidePrompt(warm(), { ...web, canInstall: false, iosSafari: true }, T0 + 2 * DAY)?.method).toBe(
      "guide",
    );
  });
  it("story widget only with a timeline in the native app", () => {
    const ctx = { ...app, surface: "story" as const, trigger: "timeline" as const, pastFirstScreen: true };
    expect(decidePrompt(warm(), ctx, T0 + 2 * DAY)?.id).toBe("widget");
    expect(decidePrompt(warm(), { ...ctx, storyHasTimeline: true }, T0 + 2 * DAY)?.id).toBe("storyWidget");
  });
  it("variant is deterministic and split", () => {
    expect(variantFor("abc")).toBe(variantFor("abc"));
    const seen = new Set(Array.from({ length: 40 }, (_, i) => variantFor(`dev${i}`)));
    expect(seen.size).toBe(2);
  });
  it("corrupt storage yields a fresh state", () => {
    expect(parseGrowthState("{nope", T0).visits).toBe(0);
    expect(parseGrowthState(JSON.stringify({ v: 2 }), T0).visits).toBe(0);
  });
});

describe("quiet surfaces", () => {
  it("never prompts on settings pages or full-screen readers", () => {
    for (const surface of ["settings", "immersive", "legal", "notfound", "admin", "onboarding"] as const)
      expect(decidePrompt(warm(), { ...app, surface }, T0 + 2 * DAY), surface).toBeNull();
  });
  it("Kolay mode only ever gets a calm note", () => {
    const d = decidePrompt(warm(), { ...app, easy: true }, T0 + 2 * DAY);
    expect(d?.placement).toBe("note");
  });
});
