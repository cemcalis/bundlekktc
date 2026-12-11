import type Database from "better-sqlite3";

/**
 * Leaf helper for the profile / feed modules: the device row that owns this device's saves / follows / mutes / history.
 * Anonymous devices own their own data; a device linked to an account reads and writes the account's hidden home
 * device, which is how everything stays in sync across devices. Reading it keeps the home row alive for the
 * profile retention job (hourly touch).
 */
export function dataOwnerId(sqlite: Database.Database, deviceId: string, now: number = Date.now()): string {
  try {
    const r = sqlite
      .prepare(
        `SELECT a.home_device_id AS home, h.last_seen_at AS seen FROM devices d
         JOIN accounts a ON a.id = d.account_id JOIN devices h ON h.id = a.home_device_id WHERE d.id = ?`,
      )
      .get(deviceId) as { home: string; seen: string } | undefined;
    if (!r) return deviceId;
    if (now - Date.parse(r.seen) > 3_600_000)
      sqlite
        .prepare("UPDATE devices SET last_seen_at = ? WHERE id = ?")
        .run(new Date(now).toISOString(), r.home);
    return r.home;
  } catch {
    return deviceId; // accounts tables not created yet (old test DBs)
  }
}
