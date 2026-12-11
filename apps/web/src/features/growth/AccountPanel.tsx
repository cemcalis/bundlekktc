"use client";

import {
  type Account,
  type AccountProviders,
  type AccountSession,
  ApiError,
  recordDone,
  type SignInResult,
} from "@ada/shared";
import { Check, Download, KeyRound, LogOut, Mail, Smartphone, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent } from "@/components/ui/Overlay";
import { useToast } from "@/components/ui/Toast";
import { track } from "@/lib/analytics";
import { formatDate, formatRelative } from "@/lib/format";
import { useProfile } from "../profile/ProfileProvider";
import { appleSignIn, renderGoogleButton } from "./oauth-web";
import { accountsApi, readSession, writeSession } from "./session";
import { updateGrowth } from "./store";
import { createPasskey, getPasskey, passkeysSupported } from "./webauthn";

const field = "h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-text-1";

type Msg = { kind: "error" | "info"; text: string } | null;

export function AccountPanel() {
  const t = useTranslations("Growth.accountPage");
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => setToken(readSession()), []);
  if (token === undefined) {
    return (
      <p role="status" className="ada-t-body text-text-2">
        {t("loading")}
      </p>
    );
  }
  return token ? (
    <SignedIn onOut={() => setToken(null)} />
  ) : (
    <SignedOut onIn={() => setToken(readSession())} />
  );
}

/** Shared by every sign-in method: stores the session, refreshes the synced profile, tells the user what merged. */
function useFinish(onIn: () => void) {
  const t = useTranslations("Growth.accountPage");
  const toast = useToast();
  const profile = useProfile();
  return useCallback(
    async (r: SignInResult, method: string) => {
      writeSession(r.session.token);
      updateGrowth((s) => recordDone(s, "account"));
      track("account_signin", { id: method, on: r.created });
      await profile.reload();
      const m = r.merged;
      toast.show(
        r.created
          ? t("welcome")
          : m.bookmarks + m.follows > 0
            ? t("merged", { bookmarks: m.bookmarks, follows: m.follows })
            : t("signedIn"),
      );
      onIn();
    },
    [onIn, profile, t, toast],
  );
}

function errText(e: unknown, t: ReturnType<typeof useTranslations>, wrong?: string): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return t("tooMany");
    if (e.status === 401 && wrong) return wrong;
    if (e.status === 503) return t("emailOff");
  }
  return t("failed");
}

function SignedOut({ onIn }: { onIn: () => void }) {
  const t = useTranslations("Growth.accountPage");
  const locale = useLocale();
  const profile = useProfile();
  const finish = useFinish(onIn);
  const [prov, setProv] = useState<AccountProviders | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const gBtn = useRef<HTMLDivElement>(null);

  useEffect(() => {
    accountsApi()
      .providers()
      .then(setProv)
      .catch(() => setProv(null));
  }, []);
  const googleId = prov?.googleClientId;
  // biome-ignore lint/correctness/useExhaustiveDependencies: render the provider button once per provider config
  useEffect(() => {
    if (!prov?.google || !googleId || !gBtn.current) return;
    renderGoogleButton(
      gBtn.current,
      googleId,
      locale,
      (idToken, nonce) => void oauth("google", idToken, nonce),
    ).catch(() => undefined);
  }, [prov?.google, googleId, locale]);

  const withDevice = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    setMsg(null);
    try {
      if (!(await profile.ensureDevice())) throw new Error("device");
      return await fn();
    } catch (e) {
      setMsg({ kind: "error", text: e instanceof ApiError ? errText(e, t) : t("passkeyFailed") });
      return null;
    } finally {
      setBusy(false);
    }
  };
  const oauth = async (p: "google" | "apple", idToken: string, nonce: string) => {
    const r = await withDevice(() => accountsApi().oauth(p, idToken, nonce));
    if (r) await finish(r, p);
  };

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await accountsApi().requestCode(email.trim(), locale);
      setSent(email.trim());
      setCode("");
    } catch (err) {
      setMsg({ kind: "error", text: errText(err, t) });
    } finally {
      setBusy(false);
    }
  };
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (!(await profile.ensureDevice())) throw new Error("device");
      const r = await accountsApi().verifyCode(sent as string, code.trim());
      await finish(r, "email");
    } catch (err) {
      setMsg({ kind: "error", text: errText(err, t, t("wrongCode")) });
    } finally {
      setBusy(false);
    }
  };
  const passkeyLogin = async () => {
    const r = await withDevice(async () => {
      const o = await accountsApi().passkeyLoginOptions();
      const cred = await getPasskey(o.options);
      return accountsApi().passkeyLoginVerify({ challengeId: o.challengeId, credential: cred });
    });
    if (r) await finish(r, "passkey");
  };
  /** No account yet: the passkey itself creates it (nothing to remember, nothing to type). */
  const passkeyCreate = async () => {
    const r = await withDevice(async () => {
      const o = await accountsApi().passkeyRegisterOptions();
      const cred = await createPasskey(o.options);
      return accountsApi().passkeyRegisterVerify({ challengeId: o.challengeId, credential: cred });
    });
    if (r && "session" in r) await finish(r, "passkey");
  };

  const hint = sent ? `${sent.slice(0, 1)}***@${sent.split("@")[1] ?? ""}` : "";
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <section aria-labelledby="ac-in" className="ada-card flex flex-col gap-4 rounded-lg p-4 md:p-5">
        <h2 id="ac-in" className="sr-only">
          {t("title")}
        </h2>
        {prov?.passkey && passkeysSupported() ? (
          <div className="flex flex-col gap-1.5">
            <Button
              block
              icon={<KeyRound aria-hidden className="size-4" />}
              onClick={passkeyLogin}
              disabled={busy}
            >
              {t("passkey")}
            </Button>
            <p className="ada-t-caption text-text-3">{t("passkeyHelp")}</p>
            <Button type="button" size="sm" variant="ghost" onClick={passkeyCreate} disabled={busy}>
              {t("passkeyCreate")}
            </Button>
          </div>
        ) : null}
        {prov?.google ? <div ref={gBtn} className="flex min-h-11 justify-center" /> : null}
        {prov?.apple && prov.appleClientId ? (
          <Button
            block
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              try {
                const a = await appleSignIn(prov.appleClientId as string);
                await oauth("apple", a.idToken, a.nonce);
              } catch {
                setMsg({ kind: "error", text: t("failed") });
              }
            }}
          >
            {t("apple")}
          </Button>
        ) : null}
        {prov?.email ? (
          <>
            {prov.passkey || prov.google || prov.apple ? (
              <p className="ada-t-caption text-center text-text-3" aria-hidden>
                {t("or")}
              </p>
            ) : null}
            {sent ? (
              <form onSubmit={verify} className="flex flex-col gap-3">
                <p className="ada-t-body-sm text-text-2" role="status">
                  {t("codeSent", { hint })}
                </p>
                <label className="ada-t-label flex flex-col gap-1.5">
                  {t("codeLabel")}
                  <input
                    className={`${field} tracking-[0.3em] tabular-nums`}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  />
                </label>
                <Button
                  type="submit"
                  block
                  disabled={busy || code.length !== 6}
                  icon={<Check aria-hidden className="size-4" />}
                >
                  {busy ? t("verifying") : t("verify")}
                </Button>
                <div className="flex flex-wrap justify-between gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => void send()} disabled={busy}>
                    {t("resend")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSent(null);
                      setMsg(null);
                    }}
                  >
                    {t("changeEmail")}
                  </Button>
                </div>
              </form>
            ) : (
              <form onSubmit={send} className="flex flex-col gap-3">
                <label className="ada-t-label flex flex-col gap-1.5">
                  {t("emailLabel")}
                  <input
                    className={field}
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    maxLength={254}
                    required
                    placeholder={t("emailPlaceholder")}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <Button
                  type="submit"
                  block
                  variant={prov.passkey ? "secondary" : "primary"}
                  disabled={busy || email.length < 5}
                  icon={<Mail aria-hidden className="size-4" />}
                >
                  {busy ? t("sending") : t("sendCode")}
                </Button>
                {prov.devMail ? <p className="ada-t-caption text-text-3">{t("devMail")}</p> : null}
              </form>
            )}
          </>
        ) : prov ? (
          <p className="ada-t-body-sm text-text-2">{t("emailOff")}</p>
        ) : null}
        <p
          aria-live="polite"
          className={`ada-t-body-sm ${msg?.kind === "error" ? "text-warning" : "text-text-2"}`}
        >
          {msg?.text}
        </p>
      </section>
      <section aria-label={t("intro")} className="flex flex-col gap-3">
        <p className="ada-t-body-lg text-text-2">{t("intro")}</p>
        <ul className="flex flex-col gap-2">
          {[t("b1"), t("b2"), t("b3")].map((b) => (
            <li key={b} className="ada-t-body flex items-center gap-2">
              <Check aria-hidden className="size-5 shrink-0 text-success" />
              {b}
            </li>
          ))}
        </ul>
        <p className="ada-t-caption text-text-3">{t("privacy")}</p>
      </section>
    </div>
  );
}

function SignedIn({ onOut }: { onOut: () => void }) {
  const t = useTranslations("Growth.accountPage");
  const locale = useLocale();
  const toast = useToast();
  const profile = useProfile();
  const [account, setAccount] = useState<Account | null>(null);
  const [sessions, setSessions] = useState<AccountSession[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, s] = await Promise.all([accountsApi().me(), accountsApi().sessions()]);
      setAccount(a);
      setSessions(s.items);
      // rotate the token now and then (the previous one stays valid for two minutes)
      const r = await accountsApi()
        .refresh()
        .catch(() => null);
      if (r) writeSession(r.token);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        writeSession(null);
        onOut();
      }
    }
  }, [onOut]);
  useEffect(() => void load(), [load]);

  const out = async (all: boolean) => {
    setBusy(true);
    try {
      await accountsApi().signOut(all);
    } catch {
      /* already gone */
    }
    writeSession(null);
    await profile.reload();
    onOut();
  };
  const download = async () => {
    try {
      const data = await accountsApi().export();
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "ada-account.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.show(t("failed"));
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await accountsApi().remove();
      writeSession(null);
      await profile.reload();
      toast.show(t("deleted"));
      onOut();
    } catch {
      toast.show(t("failed"));
      setBusy(false);
    }
  };
  const addPasskey = async () => {
    try {
      const o = await accountsApi().passkeyRegisterOptions();
      const cred = await createPasskey(o.options);
      await accountsApi().passkeyRegisterVerify({ challengeId: o.challengeId, credential: cred });
      toast.show(t("passkeyAdded"));
      void load();
    } catch {
      toast.show(t("passkeyFailed"));
    }
  };

  if (!account) {
    return (
      <p role="status" className="ada-t-body text-text-2">
        {t("loading")}
      </p>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <section aria-labelledby="ac-me" className="ada-card flex flex-col gap-3 rounded-lg p-4 md:p-5">
        <h2 id="ac-me" className="ada-t-h3">
          {t("account")}
        </h2>
        <p className="ada-t-body">{account.emailHint ?? t("signedIn")}</p>
        <p className="ada-t-caption text-text-3">
          {t("createdAt", { date: formatDate(account.createdAt, locale) })}
        </p>
        <div>
          <h3 className="ada-t-label">{t("methods")}</h3>
          <ul className="ada-t-body-sm mt-1 flex flex-col gap-1 text-text-2">
            {account.providers.map((p) => (
              <li key={p}>
                {p === "passkey"
                  ? t("method_passkey", { count: account.passkeys })
                  : t(`method_${p}` as never)}
              </li>
            ))}
          </ul>
        </div>
        {passkeysSupported() ? (
          <Button variant="secondary" icon={<KeyRound aria-hidden className="size-4" />} onClick={addPasskey}>
            {t("addPasskey")}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          icon={<LogOut aria-hidden className="size-4" />}
          onClick={() => out(false)}
          disabled={busy}
        >
          {t("signOut")}
        </Button>
        <p className="ada-t-caption text-text-3">{t("signOutNote")}</p>
      </section>

      <section aria-labelledby="ac-dev" className="ada-card flex flex-col gap-3 rounded-lg p-4 md:p-5">
        <h2 id="ac-dev" className="ada-t-h3">
          {t("devices")}
        </h2>
        <ul className="flex flex-col divide-y divide-border">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-2.5">
              <Smartphone aria-hidden className="size-5 shrink-0 text-text-3" />
              <div className="min-w-0 flex-1">
                <p className="ada-t-label">
                  {s.label}
                  {s.current ? (
                    <span className="ada-t-caption ms-2 rounded-pill bg-brand-soft px-2 py-0.5 text-brand-soft-text">
                      {t("thisDevice")}
                    </span>
                  ) : null}
                </p>
                <p className="ada-t-caption text-text-3">
                  {t("lastUsed", { time: formatRelative(s.lastUsedAt, locale) })}
                </p>
              </div>
              {!s.current ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await accountsApi()
                      .endSession(s.id)
                      .catch(() => undefined);
                    void load();
                  }}
                >
                  {t("signOutDevice")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {sessions.length > 1 ? (
          <Button variant="secondary" onClick={() => out(true)} disabled={busy}>
            {t("signOutAll")}
          </Button>
        ) : null}
      </section>

      <section
        aria-labelledby="ac-data"
        className="ada-card flex flex-col gap-3 rounded-lg p-4 md:p-5 lg:col-span-2"
      >
        <h2 id="ac-data" className="ada-t-h3">
          {t("dataTitle")}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" icon={<Download aria-hidden className="size-4" />} onClick={download}>
            {t("export")}
          </Button>
          <p className="ada-t-caption text-text-3">{t("exportNote")}</p>
        </div>
        <div>
          <Button
            variant="danger"
            icon={<Trash2 aria-hidden className="size-4" />}
            onClick={() => setConfirm(true)}
          >
            {t("delete")}
          </Button>
        </div>
      </section>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent
          modal
          title={t("deleteTitle")}
          footer={
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <Button variant="danger" onClick={remove} disabled={busy}>
                {t("deleteConfirm")}
              </Button>
              <Button variant="secondary" onClick={() => setConfirm(false)}>
                {t("keep")}
              </Button>
            </div>
          }
        >
          <p className="ada-t-body text-text-2">{t("deleteBody")}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
