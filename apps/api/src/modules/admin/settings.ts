import type { Config } from "../../config";
import type { AdaDb } from "../../db";
import { newId, nowIso } from "../../db/util";
import type { Clock } from "../../lib/time";

/** Leaf module (no imports from other modules): safe for ai/content/feed adapters to import. */
export interface SettingsDeps {
  db: AdaDb;
  config: Config;
  clock: Clock;
}

export const ELECTION_KEY = "election.mode";
export const ELECTION_BANNER_KEY = "election.banner";
const truthy = (v: unknown): boolean => v === true || v === 1 || v === "1" || v === "true";

/** Env value of ADA_ELECTION_MODE captured before the live getter is installed on the config object. */
const envFlags = new WeakMap<object, boolean>();

export function getSetting<T>(deps: Pick<SettingsDeps, "db">, key: string, fallback: T): T {
  try {
    const row = deps.db.sqlite.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
      | { value: string }
      | undefined;
    if (!row) return fallback;
    try {
      return JSON.parse(row.value) as T;
    } catch {
      return row.value as unknown as T;
    }
  } catch {
    return fallback;
  }
}

export function setSetting(deps: Pick<SettingsDeps, "db" | "clock">, key: string, value: unknown): void {
  deps.db.sqlite
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .run(key, JSON.stringify(value), nowIso(deps.clock.now()));
}

export function deleteSetting(deps: Pick<SettingsDeps, "db">, key: string): boolean {
  return deps.db.sqlite.prepare("DELETE FROM settings WHERE key = ?").run(key).changes > 0;
}

export function envElectionMode(config: Config): boolean {
  return envFlags.get(config) ?? config.ADA_ELECTION_MODE;
}

/** ARCHITECTURE section 8: election mode is on when the env flag OR settings['election.mode'] is true. */
export function isElectionMode(deps: Pick<SettingsDeps, "db" | "config">): boolean {
  return envElectionMode(deps.config) || truthy(getSetting(deps, ELECTION_KEY, false));
}

/**
 * Makes `config.ADA_ELECTION_MODE` live: every module that reads it (feed, rank, ...) then sees the
 * admin toggle without code changes. The original env value is remembered for `electionStatus`.
 */
export function installLiveElectionMode(config: Config, db: AdaDb): void {
  if (envFlags.has(config)) return;
  const env = config.ADA_ELECTION_MODE;
  envFlags.set(config, env);
  Object.defineProperty(config, "ADA_ELECTION_MODE", {
    enumerable: true,
    configurable: true,
    get: () => env || truthy(getSetting({ db }, ELECTION_KEY, false)),
  });
}

export interface ElectionStatus {
  enabled: boolean;
  env: boolean;
  setting: boolean;
  banner: string | null;
}

export function electionStatus(deps: Pick<SettingsDeps, "db" | "config">): ElectionStatus {
  const setting = truthy(getSetting(deps, ELECTION_KEY, false));
  const env = envElectionMode(deps.config);
  const banner = getSetting<string | null>(deps, ELECTION_BANNER_KEY, null);
  return { enabled: env || setting, env, setting, banner: banner?.trim() ? banner : null };
}

/** Banner for ConfigResponse: the editor's text when set, else the dictionary default passed by the caller. */
export function electionBanner(deps: Pick<SettingsDeps, "db" | "config">, fallback: string): string | null {
  const s = electionStatus(deps);
  return s.enabled ? (s.banner ?? fallback) : null;
}

export interface ModerationEntry {
  actor: string;
  action: string;
  subjectKind: string;
  subjectId?: string | undefined;
  reason?: string | null | undefined;
  detail?: unknown;
}

/** Append-only moderation_log (retained 5 years, CONTENT-POLICY section 12). */
export function logModeration(deps: Pick<SettingsDeps, "db" | "clock">, e: ModerationEntry): void {
  deps.db.sqlite
    .prepare(
      `INSERT INTO moderation_log (id, at, actor, action, subject_kind, subject_id, reason, detail, seq)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM moderation_log))`,
    )
    .run(
      newId(deps.clock.now()),
      nowIso(deps.clock.now()),
      e.actor,
      e.action,
      e.subjectKind,
      e.subjectId ?? null,
      e.reason ?? null,
      e.detail === undefined ? null : JSON.stringify(e.detail),
    );
}
