"use client";

import { Flag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent, DialogTrigger } from "@/components/ui/Overlay";
import { useToast } from "@/components/ui/Toast";
import { getBrowserApi } from "@/lib/api/client";
import { cn } from "@/lib/cn";

const REASONS = [
  { value: "wrong_fact", key: "reasonWrongFact" },
  { value: "biased", key: "reasonBiased" },
  { value: "other", key: "reasonOther" },
] as const;
type Reason = (typeof REASONS)[number]["value"];

/** "Başlık yanıltıcı mı?": anonymous report to /v1/reports (3 reports revert an AI headline to the original). */
export function ReportHeadline({
  shortId,
  aiHeadline,
  tone = "link",
  className,
}: {
  shortId: string;
  /** The shown headline was written by AI: report it as an ai_text; otherwise report the story. */
  aiHeadline: boolean;
  tone?: "link" | "chip";
  className?: string;
}) {
  const t = useTranslations("Parity.mark");
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason>("biased");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      await getBrowserApi().report({
        targetKind: aiHeadline ? "ai_text" : "story",
        targetShortId: shortId,
        ...(aiHeadline ? { aiKind: "headline" as const } : {}),
        reason,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      toast.show(t("sent"));
      setOpen(false);
      setNote("");
    } catch {
      toast.show(t("failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          data-testid="report-headline"
          className={cn(
            "ada-t-label-sm inline-flex min-h-11 items-center gap-1.5 text-text-2 underline-offset-4 hover:text-text-1",
            tone === "link"
              ? "px-3 hover:underline"
              : "rounded-pill border border-border px-3 hover:bg-bg-sunken",
            className,
          )}
        >
          <Flag aria-hidden className="size-3.5" />
          {t("misleading")}
        </button>
      </DialogTrigger>
      <DialogContent
        title={t("reportTitle")}
        modal
        footer={
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost">{t("cancel")}</Button>
            </DialogClose>
            <Button onClick={() => void submit()} disabled={busy}>
              {t("send")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="ada-t-body-sm text-text-2">{t("reportIntro")}</p>
          <fieldset className="flex flex-col gap-1">
            <legend className="sr-only">{t("reportTitle")}</legend>
            {REASONS.map((r) => (
              <label
                key={r.value}
                className="ada-t-body flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-bg-sunken"
              >
                <input
                  type="radio"
                  name="headline-report-reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => setReason(r.value)}
                  className="size-4 accent-brand"
                />
                {t(r.key)}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1.5">
            <span className="ada-t-label-sm text-text-2">{t("note")}</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 500))}
              rows={3}
              className="ada-t-body w-full rounded-md ada-card p-3 text-text-1"
            />
          </label>
        </div>
      </DialogContent>
    </Dialog>
  );
}
