import type Database from "better-sqlite3";

/**
 * Account tables (additive, idempotent; called from db/extras.ts `applyExtras`, so migrated, push-created, adopted dev
 * DBs and tests all get them). Leaf file: only the sqlite handle.
 *
 *  - accounts: no password, no plain email: `email_hash` (HMAC with a server pepper) finds the account again at sign-in,
 *    `email_hint` ("a***@gmail.com") is all the UI ever shows. `home_device_id` points at a hidden device row (app_version 'account-home', unusable token) that holds
 *    the account's saves / follows / mutes / history (the profile routes read it for every linked device = sync).
 *  - account_meta: the generated HMAC pepper.
 *  - account_identities: Apple / Google `sub` -> account.
 *  - account_login_codes: hashed 6-digit codes, 10 minutes, max 5 attempts.
 *  - account_sessions: opaque tokens (sha256 stored); rotation keeps the previous hash valid for two minutes.
 *  - account_passkeys + account_challenges: WebAuthn credentials (public keys) and one-time challenges.
 *  - devices.account_id: the anonymous device linked to an account (NULL = anonymous).
 */
export function applyAccountTables(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id text PRIMARY KEY NOT NULL,
      email_hash text,
      email_hint text,
      home_device_id text,
      locale text NOT NULL DEFAULT 'tr',
      created_at text NOT NULL,
      last_seen_at text NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS accounts_email_idx ON accounts (email_hash) WHERE email_hash IS NOT NULL;
    CREATE TABLE IF NOT EXISTS account_meta (key text PRIMARY KEY NOT NULL, value text NOT NULL);
    CREATE TABLE IF NOT EXISTS account_identities (
      provider text NOT NULL,
      subject text NOT NULL,
      account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created_at text NOT NULL,
      PRIMARY KEY (provider, subject)
    );
    CREATE INDEX IF NOT EXISTS account_identities_account_idx ON account_identities (account_id);
    CREATE TABLE IF NOT EXISTS account_login_codes (
      id text PRIMARY KEY NOT NULL,
      email_hash text NOT NULL,
      code_hash text NOT NULL,
      attempts integer NOT NULL DEFAULT 0,
      created_at text NOT NULL,
      expires_at text NOT NULL,
      consumed_at text
    );
    CREATE INDEX IF NOT EXISTS account_login_codes_email_idx ON account_login_codes (email_hash, created_at);
    CREATE TABLE IF NOT EXISTS account_sessions (
      id text PRIMARY KEY NOT NULL,
      account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      token_hash text NOT NULL,
      prev_hash text,
      prev_valid_until text,
      device_id text,
      platform text,
      label text NOT NULL,
      created_at text NOT NULL,
      rotated_at text NOT NULL,
      last_used_at text NOT NULL,
      expires_at text NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS account_sessions_token_idx ON account_sessions (token_hash);
    CREATE INDEX IF NOT EXISTS account_sessions_account_idx ON account_sessions (account_id);
    CREATE TABLE IF NOT EXISTS account_passkeys (
      id text PRIMARY KEY NOT NULL,
      account_id text NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      credential_id text NOT NULL,
      public_key text NOT NULL,
      alg integer NOT NULL,
      sign_count integer NOT NULL DEFAULT 0,
      label text NOT NULL,
      created_at text NOT NULL,
      last_used_at text
    );
    CREATE UNIQUE INDEX IF NOT EXISTS account_passkeys_cred_idx ON account_passkeys (credential_id);
    CREATE TABLE IF NOT EXISTS account_challenges (
      id text PRIMARY KEY NOT NULL,
      challenge text NOT NULL,
      purpose text NOT NULL,
      account_id text,
      expires_at text NOT NULL
    );
  `);
  const cols = sqlite.prepare("PRAGMA table_info(devices)").all() as { name: string }[];
  if (cols.length && !cols.some((c) => c.name === "account_id")) {
    sqlite.exec("ALTER TABLE devices ADD COLUMN account_id text");
  }
  if (cols.length) sqlite.exec("CREATE INDEX IF NOT EXISTS devices_account_idx ON devices (account_id)");
}
