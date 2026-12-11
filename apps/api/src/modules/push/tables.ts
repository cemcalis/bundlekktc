import type Database from "better-sqlite3";

/**
 * Push Studio tables (additive, idempotent; called from db/extras.ts `applyExtras`, so migrated, push-created,
 * adopted dev DBs and tests all get them). Leaf file: only the sqlite handle, no module imports.
 *
 *  - push_campaigns: one row per send (auto breaking/important, manual composer, digest). Holds the approval state
 *    machine, the audience, locale variants and the final stats (eligible/sent/skipped, latency).
 *  - push_inbox: the in-app notification inbox ("Bildirimler"). One row per (device, campaign); written even when
 *    the OS push was suppressed (quiet hours, daily cap, no token) so a missed push is never lost.
 *  - push_templates: reusable composer templates (tr/en title + body).
 *  - push_test_devices + push_pairing_codes: devices an admin registered as test devices (pairing code typed in
 *    the app), used by "send test to me".
 *  - push_device_settings: per-device extras that are not part of the shared Prefs contract (important tier,
 *    sound, topic and district lists).
 *  - notification_log gains campaign_id / inbox_id (+ index) for per-campaign delivery statistics.
 */
export function applyPushTables(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS push_campaigns (
      id text PRIMARY KEY NOT NULL,
      kind text NOT NULL,
      tier text NOT NULL,
      story_id text,
      title text NOT NULL,
      body text NOT NULL,
      image text,
      path text,
      url text,
      variants text,
      audience text,
      state text NOT NULL,
      reason text,
      signals text,
      template_id text,
      created_by text NOT NULL,
      created_at text NOT NULL,
      scheduled_at text,
      auto_send_at text,
      decided_by text,
      decided_at text,
      sent_at text,
      detected_at text,
      published_at text,
      stats text
    );
    CREATE INDEX IF NOT EXISTS push_campaigns_state_idx ON push_campaigns (state, auto_send_at, scheduled_at);
    CREATE INDEX IF NOT EXISTS push_campaigns_created_idx ON push_campaigns (created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS push_campaigns_auto_story_idx
      ON push_campaigns (story_id, tier) WHERE kind = 'auto' AND story_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS push_inbox (
      id text PRIMARY KEY NOT NULL,
      device_id text NOT NULL,
      campaign_id text,
      tier text NOT NULL,
      title text NOT NULL,
      body text NOT NULL,
      image text,
      path text,
      story_short_id text,
      open_token text NOT NULL,
      pushed integer NOT NULL DEFAULT 0,
      suppressed text,
      created_at text NOT NULL,
      read_at text,
      opened_at text,
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE cascade
    );
    CREATE INDEX IF NOT EXISTS push_inbox_device_idx ON push_inbox (device_id, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS push_inbox_token_idx ON push_inbox (open_token);
    CREATE UNIQUE INDEX IF NOT EXISTS push_inbox_dedupe_idx ON push_inbox (device_id, campaign_id) WHERE campaign_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS push_templates (
      id text PRIMARY KEY NOT NULL,
      name text NOT NULL,
      data text NOT NULL,
      created_by text NOT NULL,
      created_at text NOT NULL,
      updated_at text NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_test_devices (
      device_id text PRIMARY KEY NOT NULL,
      label text NOT NULL,
      created_by text NOT NULL,
      created_at text NOT NULL,
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE cascade
    );

    CREATE TABLE IF NOT EXISTS push_pairing_codes (
      code text PRIMARY KEY NOT NULL,
      label text NOT NULL,
      created_by text NOT NULL,
      created_at text NOT NULL,
      expires_at text NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_device_settings (
      device_id text PRIMARY KEY NOT NULL,
      data text NOT NULL,
      updated_at text NOT NULL,
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE cascade
    );
  `);
  const cols = sqlite.prepare("PRAGMA table_info(notification_log)").all() as { name: string }[];
  if (cols.length) {
    if (!cols.some((c) => c.name === "campaign_id"))
      sqlite.exec("ALTER TABLE notification_log ADD COLUMN campaign_id text");
    if (!cols.some((c) => c.name === "inbox_id"))
      sqlite.exec("ALTER TABLE notification_log ADD COLUMN inbox_id text");
    sqlite.exec("CREATE INDEX IF NOT EXISTS notification_log_campaign_idx ON notification_log (campaign_id)");
  }
}
