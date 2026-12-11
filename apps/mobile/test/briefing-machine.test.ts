import { describe, expect, it } from "vitest";
import {
  atRate,
  chapterAt,
  chapterFills,
  clock,
  elapsedMs,
  INITIAL,
  nextRate,
  type PlayerState,
  RATES,
  reduce,
  type Track,
} from "../src/features/briefing/machine";

/** intro(0), story0: 1..4, story1: 5..8, story2: 9..10, outro(11). 1 s per sentence. */
function track(): Track {
  const kinds: Track["sentences"][number]["kind"][] = ["intro"];
  const items = [4, 4, 2];
  const itemOf: number[] = [-1];
  items.forEach((n, i) => {
    for (let k = 0; k < n; k++) {
      kinds.push(k === 0 ? "marker" : "summary");
      itemOf.push(i);
    }
  });
  kinds.push("outro");
  itemOf.push(-1);
  const sentences = kinds.map((kind, id) => ({
    id,
    itemIndex: itemOf[id] as number,
    kind,
    text: `s${id}`,
    startMs: id * 1000,
    durationMs: 1000,
  }));
  const chapters = [0, 1, 2].map((i) => {
    const ids = sentences.filter((s) => s.itemIndex === i).map((s) => s.id);
    const from = ids[0] as number;
    const to = ids.at(-1) as number;
    return { itemIndex: i, from, to, startMs: from * 1000, endMs: (to + 1) * 1000 };
  });
  return { sentences, chapters, totalMs: sentences.length * 1000 };
}
const T = track();
const run = (s: PlayerState, ...a: Parameters<typeof reduce>[2][]) => a.reduce((x, y) => reduce(T, x, y), s);

describe("briefing player state machine", () => {
  it("play / pause / toggle / stop", () => {
    let s = run(INITIAL, { type: "play" });
    expect(s.status).toBe("playing");
    s = run(s, { type: "pause" });
    expect(s.status).toBe("paused");
    s = run(s, { type: "toggle" });
    expect(s.status).toBe("playing");
    s = run({ ...s, index: 6 }, { type: "stop" });
    expect(s).toMatchObject({ status: "idle", index: 0 });
  });

  it("pausing while not playing is a no-op", () => {
    expect(run(INITIAL, { type: "pause" })).toBe(INITIAL);
  });

  it("sentenceDone advances while playing and ends at the last sentence", () => {
    let s = run(INITIAL, { type: "play" }, { type: "sentenceDone" });
    expect(s.index).toBe(1);
    s = { status: "playing", index: 11, rate: 1 };
    s = run(s, { type: "sentenceDone" });
    expect(s).toMatchObject({ status: "ended", index: 11 });
    expect(run(s, { type: "play" })).toMatchObject({ status: "playing", index: 0 });
  });

  it("a late sentenceDone from a paused player is ignored (stale speech callback)", () => {
    const s = run(INITIAL, { type: "play" }, { type: "pause" }, { type: "sentenceDone" });
    expect(s).toMatchObject({ status: "paused", index: 0 });
  });

  it("next story jumps to the next chapter start, then the outro, then ends", () => {
    let s = run(INITIAL, { type: "play" }, { type: "nextChapter" });
    expect(s.index).toBe(1);
    s = run(s, { type: "nextChapter" });
    expect(s.index).toBe(5);
    s = run(s, { type: "nextChapter" }, { type: "nextChapter" });
    expect(s.index).toBe(11);
    s = run(s, { type: "nextChapter" });
    expect(s.status).toBe("ended");
  });

  it("previous story restarts the current story, and only goes back when already at its start", () => {
    let s: PlayerState = { status: "playing", index: 7, rate: 1 };
    s = run(s, { type: "prevChapter" });
    expect(s.index).toBe(5);
    s = run(s, { type: "prevChapter" });
    expect(s.index).toBe(1);
    s = run(s, { type: "prevChapter" });
    expect(s.index).toBe(0);
    // within the first two sentences of a story ("just started") the button means "previous story"
    s = run({ status: "playing", index: 6, rate: 1 }, { type: "prevChapter" });
    expect(s.index).toBe(1);
    s = run({ status: "playing", index: 8, rate: 1 }, { type: "prevChapter" });
    expect(s.index).toBe(5);
  });

  it("previous from the outro returns to the start of the last story", () => {
    const s = run({ status: "playing", index: 11, rate: 1 }, { type: "prevChapter" });
    expect(s.index).toBe(9);
  });

  it("navigation keeps paused paused and wakes an ended player into paused", () => {
    expect(run({ status: "paused", index: 0, rate: 1 }, { type: "nextChapter" }).status).toBe("paused");
    expect(run({ status: "ended", index: 11, rate: 1 }, { type: "prevChapter" }).status).toBe("paused");
  });

  it("seek and seekChapter clamp and ignore unknown chapters", () => {
    expect(run(INITIAL, { type: "seek", index: 999 }).index).toBe(11);
    expect(run(INITIAL, { type: "seek", index: -4 }).index).toBe(0);
    expect(run(INITIAL, { type: "seekChapter", chapter: 2 }).index).toBe(9);
    expect(run(INITIAL, { type: "seekChapter", chapter: 7 })).toBe(INITIAL);
  });

  it("speed only takes the supported steps (0.75 to 2x) and cycles around", () => {
    expect(RATES[0]).toBe(0.75);
    expect(RATES.at(-1)).toBe(2);
    expect(run(INITIAL, { type: "rate", rate: 1.5 }).rate).toBe(1.5);
    expect(run(INITIAL, { type: "rate", rate: 3 }).rate).toBe(1);
    expect(nextRate(2)).toBe(0.75);
    expect(run({ ...INITIAL, rate: 1.5 }, { type: "cycleRate" }).rate).toBe(2);
  });

  it("an empty track stays idle", () => {
    expect(reduce({ sentences: [], chapters: [], totalMs: 0 }, INITIAL, { type: "play" })).toBe(INITIAL);
  });

  it("chapterAt: intro and outro belong to no chapter", () => {
    expect(chapterAt(T, 0)).toBe(-1);
    expect(chapterAt(T, 6)).toBe(1);
    expect(chapterAt(T, 11)).toBe(-1);
  });

  it("elapsed time, per-story fills and clock formatting", () => {
    const s: PlayerState = { status: "playing", index: 7, rate: 1 };
    expect(elapsedMs(T, s)).toBe(7000);
    expect(elapsedMs(T, s, 0.5)).toBe(7500);
    expect(elapsedMs(T, { ...s, status: "ended" })).toBe(12000);
    expect(chapterFills(T, s, 0.5)).toEqual([1, 0.625, 0]);
    expect(atRate(12000, 2)).toBe(6000);
    expect(clock(65_400)).toBe("1:05");
    expect(clock(-5)).toBe("0:00");
  });
});
