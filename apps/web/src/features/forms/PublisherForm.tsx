"use client";

import { ApiError, type TakedownCreate } from "@ada/shared";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import { getBrowserApi } from "@/lib/api/client";
import { formatDateTime } from "@/lib/format";

const SCOPES = [
  "remove_source",
  "headline_link_only",
  "no_ai",
  "no_images",
  "no_social",
  "snippet_length",
  "remove_item",
] as const;
type Ack = { id: string; acknowledgeBy: string };

/** /yayinci-basvuru -> POST /v1/takedowns (the clock starts at receivedAt). */
export function PublisherForm() {
  const t = useTranslations("Rest.publisher");
  const locale = useLocale();
  const uid = useId();
  const [scope, setScope] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const [missing, setMissing] = useState(false);
  const [ack, setAck] = useState<Ack | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const g = (k: string) => String(f.get(k) ?? "").trim();
    if (scope.length === 0 || f.get("affirm") !== "on") {
      setMissing(true);
      return;
    }
    setMissing(false);
    setBusy(true);
    setErr(false);
    const body = {
      requesterName: g("name"),
      requesterEmail: g("email"),
      ...(g("org") ? { organization: g("org") } : {}),
      ...(g("role") ? { role: g("role") } : {}),
      ...(g("url") ? { url: g("url") } : {}),
      scope,
      message: g("message"),
      affirmAuthority: true,
    } as TakedownCreate;
    try {
      const r = await getBrowserApi().takedown(body);
      setAck({ id: r.id, acknowledgeBy: r.acknowledgeBy });
    } catch (e2) {
      setErr(true);
      if (!(e2 instanceof ApiError)) setErr(true);
    } finally {
      setBusy(false);
    }
  };

  if (ack)
    return (
      <div
        role="status"
        className="flex max-w-xl flex-col gap-2 rounded-lg border border-success bg-success-soft p-5"
      >
        <h2 className="ada-t-h3">{t("ok")}</h2>
        <p className="ada-t-body">
          {t("okText", { id: ack.id, time: formatDateTime(ack.acknowledgeBy, locale) })}
        </p>
      </div>
    );
  const field = "h-11 w-full rounded-md border border-border-strong bg-surface px-3 text-text-1";
  const lab = "ada-t-label flex flex-col gap-1.5";
  return (
    <form
      onSubmit={submit}
      className="flex max-w-xl flex-col gap-4 rounded-lg ada-card p-5 shadow-e1"
      aria-label={t("form")}
    >
      <h2 className="ada-t-h3">{t("form")}</h2>
      <label className={lab}>
        {t("name")}
        <input name="name" required minLength={2} maxLength={120} autoComplete="name" className={field} />
      </label>
      <label className={lab}>
        {t("email")}
        <input name="email" type="email" required maxLength={200} autoComplete="email" className={field} />
      </label>
      <label className={lab}>
        {t("org")}
        <input name="org" maxLength={160} autoComplete="organization" className={field} />
      </label>
      <label className={lab}>
        {t("role")}
        <input name="role" maxLength={120} autoComplete="organization-title" className={field} />
      </label>
      <label className={lab}>
        {t("url")}
        <input name="url" type="url" maxLength={500} className={field} />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="ada-t-label mb-1">{t("scope")}</legend>
        {SCOPES.map((s) => (
          <label key={s} className="ada-t-body flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={scope.includes(s)}
              onChange={(e) =>
                setScope((cur) => (e.target.checked ? [...cur, s] : cur.filter((x) => x !== s)))
              }
              className="size-5 accent-brand"
            />
            {t(`scopes.${s}`)}
          </label>
        ))}
      </fieldset>
      <label className={lab} htmlFor={`${uid}-m`}>
        {t("message")}
      </label>
      <textarea
        id={`${uid}-m`}
        name="message"
        required
        minLength={10}
        maxLength={4000}
        rows={5}
        className="w-full rounded-md border border-border-strong bg-surface p-3 text-text-1"
      />
      <label className="ada-t-body flex items-start gap-3">
        <input name="affirm" type="checkbox" required className="mt-1 size-5 accent-brand" />
        {t("affirm")}
      </label>
      <p className="ada-t-caption text-text-3">
        {t("privacy")}{" "}
        <Link href="/kvkk-aydinlatma" className="underline underline-offset-4">
          KVKK
        </Link>
      </p>
      {missing ? (
        <p role="alert" className="ada-t-body-sm text-warning">
          {t("required")}
        </p>
      ) : null}
      {err ? (
        <p role="alert" className="ada-t-body-sm text-warning">
          {t("error")}
        </p>
      ) : null}
      <Button type="submit" loading={busy}>
        {busy ? t("sending") : t("submit")}
      </Button>
    </form>
  );
}
