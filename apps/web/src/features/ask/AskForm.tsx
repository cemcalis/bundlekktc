"use client";

import { ApiError, type AskResponse } from "@ada/shared";
import { Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { AiLabel } from "@/components/ui/AiLabel";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/Overlay";
import { Link } from "@/i18n/navigation";
import { track } from "@/lib/analytics";
import { getBrowserApi } from "@/lib/api/client";

const KEY = "ada-ask-consent";
const hasConsent = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

/** "Haberlere Sor" with the first-use consent sheet (consent:true is sent only after an explicit yes). */
export function AskForm() {
  const t = useTranslations("Rest.ask");
  const locale = useLocale();
  const id = useId();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [res, setRes] = useState<AskResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const send = async () => {
    setBusy(true);
    setErr(null);
    setRes(null);
    try {
      track("ask_submit", { surface: "other" });
      setRes(
        await getBrowserApi().ask({
          question: q.trim(),
          region: "kktc",
          locale: locale === "tr" ? "tr" : "en",
          consent: true,
        }),
      );
    } catch (e) {
      setErr(e instanceof ApiError && e.status === 429 ? t("rate") : t("error"));
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (q.trim().length < 3) return;
    if (!hasConsent()) setConsentOpen(true);
    else void send();
  };
  const accept = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* consent held for this send only */
    }
    setConsentOpen(false);
    void send();
  };

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label htmlFor={id} className="ada-t-label">
          {t("label")}
        </label>
        <textarea
          id={id}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={300}
          rows={3}
          className="w-full resize-y rounded-md border border-border-strong bg-surface p-3 text-text-1"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            loading={busy}
            disabled={q.trim().length < 3}
            icon={<Send aria-hidden className="size-4 rtl:-scale-x-100" />}
          >
            {busy ? t("asking") : t("submit")}
          </Button>
        </div>
        <div className="flex flex-col gap-2">
          <p className="ada-t-caption text-text-3">{t("examples")}</p>
          <div className="flex flex-wrap gap-2">
            {(["ex1", "ex2", "ex3"] as const).map((k) => (
              <Chip key={k} onClick={() => setQ(t(k))}>
                {t(k)}
              </Chip>
            ))}
          </div>
        </div>
      </form>
      <div aria-live="polite">
        {err ? <p className="ada-t-body rounded-md bg-warning-soft p-3 text-warning">{err}</p> : null}
        {res ? (
          <article className="flex flex-col gap-3 rounded-lg ada-card p-4 shadow-e1">
            <AiLabel />
            {res.state === "answered" && res.answer ? (
              <p className="ada-t-body-lg whitespace-pre-line">{res.answer}</p>
            ) : (
              <>
                <h2 className="ada-t-h3">{t("refused")}</h2>
                <p className="ada-t-body text-text-2">{res.refusal ? t(`refusal.${res.refusal}`) : ""}</p>
                {res.pointer ? <p className="ada-t-body-sm text-text-2">{res.pointer}</p> : null}
              </>
            )}
            {res.citations.length > 0 ? (
              <div className="flex flex-col gap-2 border-t border-border pt-3">
                <h3 className="ada-t-label">{t("citations")}</h3>
                <ul className="flex flex-col gap-1">
                  {res.citations.map((c) => (
                    <li key={c.storyShortId}>
                      <Link href={c.path} className="ada-t-body-sm underline underline-offset-4">
                        {c.headline}
                      </Link>{" "}
                      <span className="ada-t-caption text-text-3">{c.sourceName}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </article>
        ) : null}
      </div>
      <Dialog open={consentOpen} onOpenChange={setConsentOpen}>
        <DialogContent title={t("consentTitle")} description={t("consentBody")} side="bottom">
          <div className="flex flex-col gap-4 pt-2">
            <p className="ada-t-body text-text-2">{t("consentBody")}</p>
            <Link href="/gizlilik" className="ada-t-label-sm underline underline-offset-4">
              {t("consentMore")}
            </Link>
            <div className="flex flex-wrap justify-end gap-2">
              <DialogClose asChild>
                <Button variant="secondary">{t("consentDecline")}</Button>
              </DialogClose>
              <Button onClick={accept}>{t("consentAccept")}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
