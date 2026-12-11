import { z } from "zod";
import { IsoDateTimeSchema, LocaleSchema } from "./common";
import { PlatformSchema } from "./profile";

/**
 * Accounts contract (owner: growth). Anonymous-first: a device profile keeps working without an account; an account only
 * adds sync across devices. No passwords exist. Sign-in = email one-time code | passkey | Apple | Google (the last two
 * stay disabled until the owner sets client ids; `GET /v1/accounts/providers` tells clients which buttons to show).
 */
export const ACCOUNT_PROVIDERS = ["email", "passkey", "apple", "google"] as const;
export type AccountProvider = (typeof ACCOUNT_PROVIDERS)[number];

export const AccountProvidersSchema = z.object({
  email: z.boolean(),
  passkey: z.boolean(),
  apple: z.boolean(),
  google: z.boolean(),
  /** Dev/log mail transport: codes are written to the server log instead of being mailed (never in production). */
  devMail: z.boolean(),
  /** Public OAuth client ids the web/native buttons need (null while the provider is disabled). */
  appleClientId: z.string().nullable(),
  googleClientId: z.string().nullable(),
});
export type AccountProviders = z.infer<typeof AccountProvidersSchema>;

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(5)
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
export const OtpCodeSchema = z.string().regex(/^\d{6}$/);

export const OtpRequestSchema = z.object({ email: EmailSchema, locale: LocaleSchema.optional() });
export const OtpVerifySchema = z.object({ email: EmailSchema, code: OtpCodeSchema });
export const OAuthSignInSchema = z.object({
  idToken: z.string().min(20).max(4096),
  /** Raw nonce the client generated; the ID token must carry it (or its sha256 hex). Required for Apple and Google. */
  nonce: z.string().min(8).max(128),
});

export const SessionInfoSchema = z.object({
  /** Opaque, shown once (rotate with POST /v1/accounts/session/refresh). */
  token: z.string(),
  expiresAt: IsoDateTimeSchema,
});
export const AccountSchema = z.object({
  id: z.string(),
  /** Masked, e.g. "a***@gmail.com" (the full address is not stored). */
  emailHint: z.string().nullable(),
  providers: z.array(z.enum(ACCOUNT_PROVIDERS)),
  passkeys: z.number().int().nonnegative(),
  createdAt: IsoDateTimeSchema,
});
export type Account = z.infer<typeof AccountSchema>;
export const SignInResultSchema = z.object({
  session: SessionInfoSchema,
  account: AccountSchema,
  /** True when this call created the account. */
  created: z.boolean(),
  /** What the anonymous device brought into the account on this sign-in. */
  merged: z.object({
    bookmarks: z.number().int().nonnegative(),
    follows: z.number().int().nonnegative(),
    mutes: z.number().int().nonnegative(),
  }),
});
export type SignInResult = z.infer<typeof SignInResultSchema>;

export const AccountSessionSchema = z.object({
  id: z.string(),
  platform: PlatformSchema.nullable(),
  label: z.string(),
  createdAt: IsoDateTimeSchema,
  lastUsedAt: IsoDateTimeSchema,
  current: z.boolean(),
});
export type AccountSession = z.infer<typeof AccountSessionSchema>;
export const AccountSessionsSchema = z.object({ items: z.array(AccountSessionSchema) });

export const AccountExportSchema = z.object({
  schema: z.literal("ada.account-export.v1"),
  exportedAt: IsoDateTimeSchema,
  account: AccountSchema,
  sessions: z.array(AccountSessionSchema),
  data: z.unknown(),
});
export type AccountExport = z.infer<typeof AccountExportSchema>;

/** Passkeys (WebAuthn). Options are plain JSON the browser feeds into navigator.credentials after base64url decoding. */
export const PasskeyOptionsSchema = z.object({
  challengeId: z.string(),
  options: z.record(z.string(), z.unknown()),
});
export const PasskeyVerifySchema = z.object({
  challengeId: z.string().min(8).max(64),
  /** The PublicKeyCredential JSON (id, rawId, response.{clientDataJSON, attestationObject | authenticatorData, signature}). */
  credential: z.record(z.string(), z.unknown()),
  label: z.string().max(60).optional(),
});

export const AdminAccountStatsSchema = z.object({
  accounts: z.number().int().nonnegative(),
  newLast7d: z.number().int().nonnegative(),
  activeSessions: z.number().int().nonnegative(),
  byProvider: z.record(z.string(), z.number().int().nonnegative()),
  providersEnabled: AccountProvidersSchema,
});
