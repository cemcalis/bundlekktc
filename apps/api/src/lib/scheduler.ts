import { KKTC_TZ } from "./time";
import { zonedToUtcMs } from "./xml";

export interface JobRunRecord {
  at: number;
  ok: boolean;
  durationMs: number;
  error?: string;
}
/** Implemented by the DB module; the scheduler never touches storage directly. */
export interface SchedulerStore {
  getLastRun(name: string): Promise<JobRunRecord | null>;
  recordRun(name: string, rec: JobRunRecord): Promise<void>;
}
export const memoryStore = (): SchedulerStore & { map: Map<string, JobRunRecord> } => {
  const map = new Map<string, JobRunRecord>();
  return { map, getLastRun: async (n) => map.get(n) ?? null, recordRun: async (n, r) => void map.set(n, r) };
};

export interface JobContext {
  name: string;
  signal: AbortSignal;
  scheduledFor: number;
  now: () => number;
}
export interface JobSpec {
  name: string;
  run: (ctx: JobContext) => Promise<void> | void;
  /** fixed interval in ms ... */
  everyMs?: number;
  /** ... or daily wall-clock times "HH:MM" in timeZone */
  dailyAt?: string[];
  timeZone?: string; // default Europe/Nicosia
  /** random extra delay in [0, jitterMs) added to every scheduled run */
  jitterMs?: number;
  /** interval jobs: run immediately on start when never run / overdue (default true) */
  runOnStart?: boolean;
  /** abort signal fires after this many ms (job should honor it) */
  timeoutMs?: number;
}
export interface JobStatus {
  name: string;
  schedule: string;
  running: boolean;
  nextRunAt: number | null;
  lastRun: JobRunRecord | null;
  runs: number;
  failures: number;
  skippedOverlaps: number;
}
export interface SchedulerOptions {
  store?: SchedulerStore;
  now?: () => number;
  random?: () => number;
  onError?: (name: string, err: unknown) => void;
  onRun?: (name: string, rec: JobRunRecord) => void;
}
const MAX_TIMER = 2 ** 31 - 1;

function ymdInZone(ms: number, tz: string): [number, number, number] {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(new Date(ms))
    .split("-");
  return [Number(p[0]), Number(p[1]), Number(p[2])];
}
/** Next wall-clock occurrence strictly after `after` (UTC ms) for any of the "HH:MM" times in tz. */
export function nextDailyAfter(after: number, times: string[], tz: string): number {
  const parsed = times.map((t) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
    if (!m || +m[1]! > 23 || +m[2]! > 59) throw new Error(`bad time "${t}", expected HH:MM`);
    return [+m[1]!, +m[2]!] as const;
  });
  const [y, mo, d] = ymdInZone(after, tz);
  let best = Number.POSITIVE_INFINITY;
  for (let off = 0; off <= 2; off++) {
    for (const [h, mi] of parsed) {
      const t = zonedToUtcMs(y, mo - 1, d + off, h, mi, 0, 0, tz);
      if (t > after && t < best) best = t;
    }
  }
  return best;
}

interface JobState {
  spec: JobSpec;
  timer: ReturnType<typeof setTimeout> | null;
  nextAt: number | null;
  running: Promise<void> | null;
  abort: AbortController | null;
  last: JobRunRecord | null;
  runs: number;
  failures: number;
  skipped: number;
}

/** Every started scheduler (admin health board lists all jobs without each module registering itself). */
const liveSchedulers = new Set<Scheduler>();
export function allSchedulerStatus(): JobStatus[] {
  return [...liveSchedulers].flatMap((s) => s.status());
}

export class Scheduler {
  private jobs = new Map<string, JobState>();
  private started = false;
  private stopping = false;
  private now: () => number;
  private random: () => number;
  constructor(private opts: SchedulerOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.random = opts.random ?? Math.random;
  }
  add(spec: JobSpec): this {
    if (this.jobs.has(spec.name)) throw new Error(`duplicate job ${spec.name}`);
    if (!!spec.everyMs === !!spec.dailyAt?.length)
      throw new Error(`job ${spec.name}: set exactly one of everyMs / dailyAt`);
    if (spec.everyMs !== undefined && spec.everyMs <= 0)
      throw new Error(`job ${spec.name}: everyMs must be > 0`);
    if (spec.dailyAt) nextDailyAfter(0, spec.dailyAt, spec.timeZone ?? KKTC_TZ); // validate
    this.jobs.set(spec.name, {
      spec,
      timer: null,
      nextAt: null,
      running: null,
      abort: null,
      last: null,
      runs: 0,
      failures: 0,
      skipped: 0,
    });
    if (this.started) void this.arm(this.jobs.get(spec.name) as JobState);
    return this;
  }
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.stopping = false;
    liveSchedulers.add(this);
    await Promise.all([...this.jobs.values()].map((j) => this.arm(j)));
  }
  private jitter(spec: JobSpec): number {
    return spec.jitterMs ? Math.floor(this.random() * spec.jitterMs) : 0;
  }
  private async arm(j: JobState): Promise<void> {
    const { spec } = j;
    try {
      j.last = (await this.opts.store?.getLastRun(spec.name)) ?? j.last;
    } catch (e) {
      this.opts.onError?.(spec.name, e);
    }
    if (this.stopping) return;
    const now = this.now();
    let at: number;
    if (spec.everyMs) {
      if (j.last) at = Math.max(now, j.last.at + spec.everyMs);
      else at = spec.runOnStart === false ? now + spec.everyMs : now;
    } else {
      at = nextDailyAfter(now, spec.dailyAt as string[], spec.timeZone ?? KKTC_TZ);
    }
    this.schedule(j, at + this.jitter(spec));
  }
  private schedule(j: JobState, at: number): void {
    if (this.stopping) return;
    if (j.timer) clearTimeout(j.timer);
    j.nextAt = at;
    const delay = Math.max(0, at - this.now());
    j.timer = setTimeout(
      () => {
        j.timer = null;
        if (this.now() < at - 1) return this.schedule(j, at); // long delays re-evaluated in chunks
        void this.fire(j, at);
      },
      Math.min(delay, MAX_TIMER),
    );
    (j.timer as { unref?: () => void }).unref?.();
  }
  private async fire(j: JobState, scheduledFor: number): Promise<void> {
    await this.execute(j, scheduledFor);
    if (this.stopping) return;
    const { spec } = j;
    const now = this.now();
    const next = spec.everyMs
      ? now + spec.everyMs
      : nextDailyAfter(now, spec.dailyAt as string[], spec.timeZone ?? KKTC_TZ);
    this.schedule(j, next + this.jitter(spec));
  }
  private execute(j: JobState, scheduledFor: number): Promise<void> {
    if (j.running) {
      j.skipped++;
      return Promise.resolve();
    }
    const p = (async () => {
      const t0 = this.now();
      const ac = new AbortController();
      j.abort = ac;
      let to: ReturnType<typeof setTimeout> | undefined;
      if (j.spec.timeoutMs) to = setTimeout(() => ac.abort(new Error("job timeout")), j.spec.timeoutMs);
      let rec: JobRunRecord;
      try {
        await j.spec.run({ name: j.spec.name, signal: ac.signal, scheduledFor, now: this.now });
        rec = { at: t0, ok: true, durationMs: this.now() - t0 };
      } catch (e) {
        j.failures++;
        this.opts.onError?.(j.spec.name, e);
        rec = {
          at: t0,
          ok: false,
          durationMs: this.now() - t0,
          error: e instanceof Error ? e.message : String(e),
        };
      } finally {
        if (to) clearTimeout(to);
        j.abort = null;
      }
      j.runs++;
      j.last = rec;
      try {
        await this.opts.store?.recordRun(j.spec.name, rec);
      } catch (e) {
        this.opts.onError?.(j.spec.name, e);
      }
      this.opts.onRun?.(j.spec.name, rec);
    })();
    j.running = p.finally(() => {
      j.running = null;
    });
    return j.running;
  }
  /** Manual trigger (admin). Returns false when the job is unknown or already running. */
  async runNow(name: string): Promise<boolean> {
    const j = this.jobs.get(name);
    if (!j || j.running) return false;
    await this.execute(j, this.now());
    return true;
  }
  /** Stop timers, abort running jobs after graceMs, and wait for them. */
  async stop(graceMs = 10_000): Promise<void> {
    this.stopping = true;
    this.started = false;
    liveSchedulers.delete(this);
    const running: Promise<void>[] = [];
    for (const j of this.jobs.values()) {
      if (j.timer) clearTimeout(j.timer);
      j.timer = null;
      j.nextAt = null;
      if (j.running) running.push(j.running);
    }
    if (!running.length) return;
    const t = setTimeout(() => {
      for (const j of this.jobs.values()) j.abort?.abort(new Error("scheduler stopping"));
    }, graceMs);
    await Promise.allSettled(running);
    clearTimeout(t);
  }
  status(): JobStatus[] {
    return [...this.jobs.values()].map((j) => ({
      name: j.spec.name,
      schedule: j.spec.everyMs
        ? `every ${j.spec.everyMs}ms`
        : `daily ${j.spec.dailyAt?.join(",")} ${j.spec.timeZone ?? KKTC_TZ}`,
      running: !!j.running,
      nextRunAt: j.nextAt,
      lastRun: j.last,
      runs: j.runs,
      failures: j.failures,
      skippedOverlaps: j.skipped,
    }));
  }
}
