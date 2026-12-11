import {
  AccountExportSchema,
  AccountProvidersSchema,
  AccountSchema,
  AccountSessionsSchema,
  AdminAccountStatsSchema,
  OAuthSignInSchema,
  OtpRequestSchema,
  OtpVerifySchema,
  PasskeyOptionsSchema,
  PasskeyVerifySchema,
  SessionInfoSchema,
  SignInResultSchema,
} from "@ada/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { errors, toErrorBody } from "../../lib/errors";
import { rateLimitRoute } from "../../lib/rate-limit";
import { type Clock, systemClock } from "../../lib/time";
import { requireAdmin } from "../admin/auth";
import { resolveDevice } from "../profile/service";
import { devMail, memoryMail, parseSmtpUrl, smtpMail } from "./mail";
import {
  type AccountRuntime,
  accountOf,
  adminStats,
  assertPepper,
  type Deps,
  type DeviceRef,
  deleteAccount,
  endAllSessions,
  endSession,
  exportAccount,
  listSessions,
  oauthSignIn,
  passkeyLoginOptions,
  passkeyLoginVerify,
  passkeyRegisterOptions,
  passkeyRegisterVerify,
  providers,
  requestEmailCode,
  resolveSession,
  rotateSession,
  type SessionCtx,
  verifyEmailCode,
} from "./service";

declare module "fastify" {
  interface FastifyInstance {
    /** Mail transport and JWKS fetcher of the accounts module (tests replace them). */
    accounts: AccountRuntime;
  }
}

export interface AccountRoutesOptions {
  clock?: Clock;
}

/** Production without SMTP has no mail (email sign-in reports itself disabled); development logs to the console; tests keep an outbox. */
export function defaultMail(config: Deps["config"]): AccountRuntime["mail"] {
  if (config.ADA_SMTP_URL) return smtpMail(parseSmtpUrl(config.ADA_SMTP_URL, config.ADA_MAIL_FROM));
  if (config.NODE_ENV === "test") return memoryMail();
  return config.NODE_ENV === "production" ? null : devMail();
}

const plugin: FastifyPluginAsyncZod<AccountRoutesOptions> = async (app, opts) => {
  const clock = opts.clock ?? systemClock;
  const deps = (): Deps => ({ db: app.ada, config: app.config, clock, log: app.log });
  app.setErrorHandler((err: unknown, req: FastifyRequest, reply: FastifyReply) => {
    const { status, body } = toErrorBody(err, req.id);
    if (status >= 500) req.log.error({ err: (err as Error)?.message }, "accounts request failed");
    return reply.status(status).send(body);
  });
  app.addHook("onReady", async () => assertPepper(deps()));
  app.addHook("onSend", async (_req, reply, payload) => {
    void reply.header("cache-control", "private, no-store");
    void reply.header("vary", "Authorization");
    return payload;
  });

  const device = (req: FastifyRequest): DeviceRef => {
    const d = resolveDevice(deps(), req.headers.authorization);
    if (!d) throw errors.unauthorized("Device token required");
    return { id: d.id, platform: d.platform };
  };
  const session = (req: FastifyRequest): SessionCtx => {
    const s = resolveSession(deps(), req.headers.authorization);
    if (!s) throw errors.unauthorized("Session required");
    return s;
  };
  const T = ["accounts"];
  const auth = rateLimitRoute("auth");

  app.get(
    "/v1/accounts/providers",
    {
      schema: {
        tags: T,
        summary: "Which sign-in methods are enabled",
        response: { 200: AccountProvidersSchema },
      },
    },
    async () => providers(deps(), app.accounts),
  );

  // email one-time code: the answer never reveals whether the address has an account
  app.post(
    "/v1/accounts/email/request",
    {
      ...auth,
      schema: {
        tags: T,
        summary: "Send a 6-digit code (10 minutes, 5 tries, 3 per hour per address)",
        body: OtpRequestSchema,
        response: { 202: z.object({ ok: z.literal(true), resendAfterSec: z.number() }) },
      },
    },
    async (req, reply) => {
      await requestEmailCode(deps(), app.accounts, req.body.email, req.body.locale);
      return reply.status(202).send({ ok: true, resendAfterSec: 30 });
    },
  );
  app.post(
    "/v1/accounts/email/verify",
    {
      ...auth,
      schema: {
        tags: T,
        summary:
          "Verify the code: signs in (or creates the account) and merges this device's saves, follows and mutes",
        body: OtpVerifySchema,
        response: { 200: SignInResultSchema },
      },
    },
    async (req) => verifyEmailCode(deps(), req.body.email, req.body.code, device(req)),
  );

  for (const p of ["apple", "google"] as const) {
    app.post(
      `/v1/accounts/${p}`,
      {
        ...auth,
        schema: {
          tags: T,
          summary: `Sign in with ${p === "apple" ? "Apple" : "Google"} (ID token verified against the provider's JWKS; disabled until client ids are set)`,
          body: OAuthSignInSchema,
          response: { 200: SignInResultSchema },
        },
      },
      async (req) => oauthSignIn(deps(), app.accounts, p, req.body, device(req)),
    );
  }

  // passkeys
  app.post(
    "/v1/accounts/passkeys/register/options",
    {
      ...auth,
      schema: {
        tags: T,
        summary:
          "WebAuthn creation options: add a passkey (session) or create an account with one (device token)",
        response: { 200: PasskeyOptionsSchema },
      },
    },
    async (req) => {
      const s = resolveSession(deps(), req.headers.authorization);
      if (!s) device(req);
      return passkeyRegisterOptions(deps(), s);
    },
  );
  app.post(
    "/v1/accounts/passkeys/register/verify",
    {
      ...auth,
      schema: { tags: T, summary: "Store the new passkey", body: PasskeyVerifySchema },
    },
    async (req) => {
      const s = resolveSession(deps(), req.headers.authorization);
      return passkeyRegisterVerify(deps(), s, s ? null : device(req), req.body);
    },
  );
  app.post(
    "/v1/accounts/passkeys/login/options",
    {
      ...auth,
      schema: {
        tags: T,
        summary: "WebAuthn request options (discoverable credential)",
        response: { 200: PasskeyOptionsSchema },
      },
    },
    async () => passkeyLoginOptions(deps()),
  );
  app.post(
    "/v1/accounts/passkeys/login/verify",
    {
      ...auth,
      schema: {
        tags: T,
        summary: "Sign in with a passkey",
        body: PasskeyVerifySchema,
        response: { 200: SignInResultSchema },
      },
    },
    async (req) => passkeyLoginVerify(deps(), device(req), req.body),
  );

  // session + account
  app.get(
    "/v1/accounts/me",
    { schema: { tags: T, summary: "The signed-in account", response: { 200: AccountSchema } } },
    async (req) => accountOf(deps(), session(req).account),
  );
  app.post(
    "/v1/accounts/session/refresh",
    {
      ...auth,
      schema: {
        tags: T,
        summary: "Rotate the session token (the old one works for 2 more minutes)",
        response: { 200: SessionInfoSchema },
      },
    },
    async (req) => rotateSession(deps(), session(req)),
  );
  app.get(
    "/v1/accounts/sessions",
    { schema: { tags: T, summary: "Signed-in devices", response: { 200: AccountSessionsSchema } } },
    async (req) => ({ items: listSessions(deps(), session(req)) }),
  );
  app.delete(
    "/v1/accounts/sessions/:id",
    {
      schema: {
        tags: T,
        summary: "Sign one device out",
        params: z.object({ id: z.string().min(8).max(40) }),
      },
    },
    async (req, reply) => {
      const s = session(req);
      if (!endSession(deps(), s.account.id, req.params.id)) throw errors.notFound("Session not found");
      return reply.status(204).send();
    },
  );
  app.post(
    "/v1/accounts/signout",
    {
      schema: {
        tags: T,
        summary: "Sign this device out (all=true: every device). Content stays with the account.",
        body: z.object({ all: z.boolean().optional() }).optional(),
      },
    },
    async (req, reply) => {
      const s = session(req);
      if (req.body?.all) endAllSessions(deps(), s.account.id);
      else endSession(deps(), s.account.id, s.sessionId);
      return reply.status(204).send();
    },
  );
  app.get(
    "/v1/accounts/export",
    {
      schema: {
        tags: T,
        summary: "Data export (ada.account-export.v1, KVKK / GDPR)",
        response: { 200: AccountExportSchema },
      },
    },
    async (req) => exportAccount(deps(), session(req)),
  );
  app.delete(
    "/v1/accounts/me",
    {
      schema: {
        tags: T,
        summary:
          "Delete the account, its sessions, passkeys and synced saves / follows / history (irreversible)",
      },
    },
    async (req, reply) => {
      deleteAccount(deps(), session(req).account.id);
      return reply.status(204).send();
    },
  );

  // admin: counts only, no browsing of people
  app.get(
    "/v1/admin/accounts/stats",
    {
      onRequest: requireAdmin,
      config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
      schema: {
        tags: ["admin"],
        summary: "Account counts (no personal data)",
        response: { 200: AdminAccountStatsSchema },
      },
    },
    async () => adminStats(deps(), app.accounts),
  );
};

export default plugin;
