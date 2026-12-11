import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStore, nextDailyAfter, Scheduler } from "../../src/lib/scheduler";

beforeEach(() => vi.useFakeTimers({ now: Date.UTC(2026, 10, 26, 10, 0, 0) }));
afterEach(() => vi.useRealTimers());

describe("nextDailyAfter", () => {
  it("honors the IANA zone (Nicosia is UTC+2 in winter, UTC+3 in summer)", () => {
    const winter = nextDailyAfter(Date.UTC(2026, 10, 26, 10, 0), ["07:30"], "Europe/Nicosia");
    expect(new Date(winter).toISOString()).toBe("2026-11-27T05:30:00.000Z");
    const summer = nextDailyAfter(Date.UTC(2026, 6, 1, 0, 0), ["07:30"], "Europe/Nicosia");
    expect(new Date(summer).toISOString()).toBe("2026-07-01T04:30:00.000Z");
    const later = nextDailyAfter(Date.UTC(2026, 10, 26, 10, 0), ["07:30", "19:00"], "Europe/Nicosia");
    expect(new Date(later).toISOString()).toBe("2026-11-26T17:00:00.000Z");
  });
  it("rejects bad times", () => expect(() => nextDailyAfter(0, ["25:00"], "UTC")).toThrow());
});

describe("Scheduler", () => {
  it("runs interval jobs, runs on start, persists last run", async () => {
    const store = memoryStore();
    const run = vi.fn(async () => {});
    const s = new Scheduler({ store });
    s.add({ name: "ingest", everyMs: 60_000, run });
    await s.start();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000 * 2);
    expect(run).toHaveBeenCalledTimes(3);
    expect(store.map.get("ingest")?.ok).toBe(true);
    await s.stop();
  });
  it("uses persisted lastRun to avoid immediate re-run after restart", async () => {
    const store = memoryStore();
    store.map.set("j", { at: Date.now() - 10_000, ok: true, durationMs: 1 });
    const run = vi.fn();
    const s = new Scheduler({ store }).add({ name: "j", everyMs: 60_000, run });
    await s.start();
    await vi.advanceTimersByTimeAsync(49_000);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(run).toHaveBeenCalledTimes(1);
    await s.stop();
  });
  it("isolates errors and keeps scheduling", async () => {
    const onError = vi.fn();
    const ok = vi.fn();
    let n = 0;
    const s = new Scheduler({ onError })
      .add({
        name: "bad",
        everyMs: 1000,
        run: () => {
          n++;
          throw new Error("boom");
        },
      })
      .add({ name: "good", everyMs: 1000, run: ok });
    await s.start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(n).toBeGreaterThanOrEqual(3);
    expect(ok).toHaveBeenCalled();
    const st = s.status().find((x) => x.name === "bad");
    expect(st).toMatchObject({ failures: n, lastRun: { ok: false, error: "boom" } });
    await s.stop();
  });
  it("prevents overlap", async () => {
    let active = 0;
    let max = 0;
    const s = new Scheduler().add({
      name: "slow",
      everyMs: 100,
      run: async () => {
        active++;
        max = Math.max(max, active);
        await new Promise((r) => setTimeout(r, 250));
        active--;
      },
    });
    await s.start();
    await vi.advanceTimersByTimeAsync(10);
    await expect(s.runNow("slow")).resolves.toBe(false); // already running
    await vi.advanceTimersByTimeAsync(1500);
    expect(max).toBe(1);
    expect(s.status()[0]?.runs).toBeGreaterThanOrEqual(2);
    const stopping = s.stop();
    await vi.advanceTimersByTimeAsync(300);
    await stopping;
  });
  it("applies jitter and fires daily jobs in zone", async () => {
    const run = vi.fn();
    const s = new Scheduler({ random: () => 0.5 }).add({
      name: "daily",
      dailyAt: ["13:00"],
      timeZone: "Europe/Nicosia",
      jitterMs: 10_000,
      run,
    });
    await s.start();
    const st = () => s.status()[0] as { nextRunAt: number };
    expect(new Date(st().nextRunAt).toISOString()).toBe("2026-11-26T11:00:05.000Z");
    await vi.advanceTimersByTimeAsync(3_600_000 + 4_000);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(run).toHaveBeenCalledTimes(1);
    expect(new Date(st().nextRunAt).toISOString()).toBe("2026-11-27T11:00:05.000Z");
    await s.stop();
  });
  it("aborts on timeout and stops gracefully", async () => {
    let aborted = false;
    const s = new Scheduler().add({
      name: "t",
      everyMs: 10_000,
      timeoutMs: 500,
      run: ({ signal }) =>
        new Promise<void>((res) =>
          signal.addEventListener("abort", () => {
            aborted = true;
            res();
          }),
        ),
    });
    await s.start();
    await vi.advanceTimersByTimeAsync(600);
    expect(aborted).toBe(true);
    await s.stop();
    const before = s.status()[0]?.runs;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.status()[0]?.runs).toBe(before);
  });
  it("stop() waits for a running job", async () => {
    let done = false;
    const s = new Scheduler().add({
      name: "w",
      everyMs: 10_000,
      run: () =>
        new Promise<void>((r) =>
          setTimeout(() => {
            done = true;
            r();
          }, 300),
        ),
    });
    await s.start();
    await vi.advanceTimersByTimeAsync(10);
    const p = s.stop(5000);
    await vi.advanceTimersByTimeAsync(400);
    await p;
    expect(done).toBe(true);
  });
  it("validates specs", () => {
    const s = new Scheduler();
    expect(() => s.add({ name: "x", run: () => {} })).toThrow();
    expect(() => s.add({ name: "x", everyMs: 1, dailyAt: ["01:00"], run: () => {} })).toThrow();
  });
});
