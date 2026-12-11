import { createTranslator, resolveLocale, type Translator } from "@ada/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Config } from "../../config";
import type { AdaDb } from "../../db";
import { sha256Hex } from "../../db/util";
import { dataOwnerId } from "../accounts/link";
import { electionBanner } from "../admin/settings";

/** Everything a feed builder needs; created once per request. */
export interface FeedEnv {
  sqlite: AdaDb["sqlite"];
  config: Config;
  t: Translator;
  locale: string;
  now: number;
  profile: DeviceProfile | null;
}

export interface DeviceProfile {
  deviceId: string;
  follows: { kind: string; ref: string }[];
  mutes: { kind: string; ref: string }[];
}

const DEV_IMAGE_SECRET = "ada-dev-image-secret-not-for-production";
export const imageSecret = (c: Config) => c.ADA_IMAGE_SECRET ?? DEV_IMAGE_SECRET;

/** Resolve the anonymous device from `Authorization: Bearer <token>` (sha256 of the token is stored). */
export function loadProfile(sqlite: AdaDb["sqlite"], req: FastifyRequest): DeviceProfile | null {
  const h = req.headers.authorization;
  if (!h?.startsWith("Bearer ")) return null;
  const token = h.slice(7).trim();
  if (token.length < 16 || token.length > 256) return null;
  const dev = sqlite.prepare("SELECT id FROM devices WHERE token_hash = ?").get(sha256Hex(token)) as
    | { id: string }
    | undefined;
  if (!dev) return null;
  const rows = (table: "follows" | "mutes") =>
    sqlite.prepare(`SELECT kind, ref FROM ${table} WHERE device_id = ?`).all(dataOwnerId(sqlite, dev.id)) as {
      kind: string;
      ref: string;
    }[];
  return { deviceId: dev.id, follows: rows("follows"), mutes: rows("mutes") };
}

export function makeEnv(
  db: AdaDb,
  config: Config,
  req: FastifyRequest,
  opts: { personalize?: boolean } = {},
): FeedEnv {
  const locale = resolveLocale(req.headers["accept-language"]);
  return {
    sqlite: db.sqlite,
    config,
    t: createTranslator(locale),
    locale,
    now: Date.now(),
    profile: opts.personalize === false ? null : loadProfile(db.sqlite, req),
  };
}

export function fail(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.status(status).send({ error: { code, message } });
}

/** Editor-written election banner (admin settings) or the dictionary default; null when election mode is off. */
export function electionBannerOf(env: Pick<FeedEnv, "sqlite" | "config" | "t">): string | null {
  return electionBanner(
    { db: { sqlite: env.sqlite } as AdaDb, config: env.config },
    env.t("ai.electionNotice"),
  );
}
