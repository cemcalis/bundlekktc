"use client";

import type { KeyPoint } from "@ada/shared";
import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { AiLabel } from "@/components/ui/AiLabel";
import { ExternalButtonLink } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Overlay";
import { type EvidenceSource, KeyPoints } from "./KeyPoints";

/** AI summary sheet: bottom sheet on phones, 420 px end drawer on desktop; pinned "Orijinali oku" button. */
export function SummarySheet({
  trigger,
  title,
  sourceCount,
  points,
  evidence,
  originalHref,
  originalDomain,
  rel,
  thin = false,
}: {
  trigger: ReactNode;
  title: string;
  sourceCount: number;
  points: KeyPoint[];
  evidence?: Record<string, EvidenceSource>;
  originalHref: string;
  originalDomain: string;
  rel?: string;
  /** Not enough evidence: show the refusal text instead of points. */
  thin?: boolean;
}) {
  const t = useTranslations("Ui.summarySheet");
  const ai = useTranslations("ai");
  const a = useTranslations("action");
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        title={title}
        footer={
          <ExternalButtonLink
            href={originalHref}
            rel={rel}
            block
            iconEnd={<ExternalLink aria-hidden className="size-4" />}
          >
            {`${a("readOriginal")}: ${originalDomain}`}
          </ExternalButtonLink>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <AiLabel />
            <span className="ada-t-caption text-text-2">{t("title", { count: sourceCount })}</span>
          </div>
          {thin ? (
            <p className="ada-t-body text-text-2">{ai("thinEvidence")}</p>
          ) : (
            <KeyPoints points={points} evidence={evidence} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
