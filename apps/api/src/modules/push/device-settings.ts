import { DISTRICT_IDS, LIMITS, type Prefs } from "@ada/shared";
import { z } from "zod";
import { nowIso } from "../../db/util";
import type { Deps } from "../content/types";
import { type DeviceRow, patchPrefs } from "../profile/service";

/**
 * Notification settings in plain language, as the app shows them:
 *  Son dakika (breaking) / Önemli haberler (important) / Günlük özet (digest) + topic and district lists,
 *  quiet hours, sound. The first three legacy fields live in `devices.prefs.push` (shared Prefs contract); the extras
 *  (important tier, sound, topic + district lists) live in `push_device_settings` so the contract stays untouched.
 */
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const DeviceExtrasSchema = z.object({
  important: z.boolean().default(false),
  sound: z.boolean().default(true),
  /** Topic slugs the user wants "important" pushes for (in addition to followed topics). */
  topics: z.array(z.string().min(1).max(64)).max(30).default([]),
  /** District ids the user wants pushes for (in addition to the legacy single district alert). */
  districts: z.array(z.string().min(1).max(64)).max(10).default([]),
});
export type DeviceExtras = z.infer<typeof DeviceExtrasSchema>;

export const PushSettingsSchema = z.object({
  breaking: z.boolean(),
  important: z.boolean(),
  digest: z.boolean(),
  districtAlerts: z.boolean(),
  sound: z.boolean(),
  topics: z.array(z.string()),
  districts: z.array(z.string()),
  maxPerDay: z.number().int().min(1).max(LIMITS.maxPushPerDay),
  quietHours: z.object({ enabled: z.boolean(), from: hhmm, to: hhmm }),
});
export type PushSettings = z.infer<typeof PushSettingsSchema>;

export const PushSettingsPatchSchema = z
  .object({
    breaking: z.boolean(),
    important: z.boolean(),
    digest: z.boolean(),
    districtAlerts: z.boolean(),
    sound: z.boolean(),
    topics: DeviceExtrasSchema.shape.topics,
    districts: DeviceExtrasSchema.shape.districts,
    maxPerDay: z.number().int().min(1).max(LIMITS.maxPushPerDay),
    quietHours: z.object({ enabled: z.boolean(), from: hhmm, to: hhmm }).partial(),
  })
  .partial();
export type PushSettingsPatch = z.infer<typeof PushSettingsPatchSchema>;

export function getExtras(deps: Pick<Deps, "db">, deviceId: string): DeviceExtras {
  const r = deps.db.sqlite
    .prepare("SELECT data FROM push_device_settings WHERE device_id = ?")
    .get(deviceId) as { data: string } | undefined;
  let raw: unknown = {};
  try {
    raw = r ? JSON.parse(r.data) : {};
  } catch {
    raw = {};
  }
  const p = DeviceExtrasSchema.safeParse(raw);
  return p.success ? p.data : DeviceExtrasSchema.parse({});
}

/** All extras at once (the sender reads them for every recipient). */
export function allExtras(deps: Pick<Deps, "db">): Map<string, DeviceExtras> {
  const rows = deps.db.sqlite.prepare("SELECT device_id, data FROM push_device_settings").all() as {
    device_id: string;
    data: string;
  }[];
  const out = new Map<string, DeviceExtras>();
  for (const r of rows) {
    try {
      const p = DeviceExtrasSchema.safeParse(JSON.parse(r.data));
      if (p.success) out.set(r.device_id, p.data);
    } catch {
      /* ignore corrupt row: defaults apply */
    }
  }
  return out;
}

export function getPushSettings(deps: Pick<Deps, "db">, d: DeviceRow): PushSettings {
  const x = getExtras(deps, d.id);
  const p = d.prefs.push;
  return {
    breaking: p.breaking,
    important: x.important,
    digest: p.digest,
    districtAlerts: p.districtAlerts,
    sound: x.sound,
    topics: x.topics,
    districts: x.districts,
    maxPerDay: p.maxPerDay,
    quietHours: p.quietHours,
  };
}

export function updatePushSettings(
  deps: Pick<Deps, "db" | "clock" | "config" | "log">,
  d: DeviceRow,
  patch: PushSettingsPatch,
): PushSettings {
  const { important, sound, topics, districts, ...legacy } = patch;
  const known = new Set<string>(DISTRICT_IDS);
  const cleanDistricts = districts?.filter((x) => known.has(x));
  let prefs: Prefs = d.prefs;
  if (Object.keys(legacy).length > 0) prefs = patchPrefs(deps, d, { push: legacy } as never);
  if (
    important !== undefined ||
    sound !== undefined ||
    topics !== undefined ||
    cleanDistricts !== undefined
  ) {
    const cur = getExtras(deps, d.id);
    const next: DeviceExtras = {
      important: important ?? cur.important,
      sound: sound ?? cur.sound,
      topics: topics ? [...new Set(topics)] : cur.topics,
      districts: cleanDistricts ? [...new Set(cleanDistricts)] : cur.districts,
    };
    deps.db.sqlite
      .prepare(
        `INSERT INTO push_device_settings (device_id, data, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
      )
      .run(d.id, JSON.stringify(next), nowIso(deps.clock.now()));
  }
  return getPushSettings(deps, { ...d, prefs });
}
