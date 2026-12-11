"use client";

import type { Headline as HeadlineData } from "@ada/shared";
import { useTranslations } from "next-intl";
import { hasAlternateHeadline, useShowOriginal } from "@/components/story/Headline";
import { HeadlineMark } from "./HeadlineMark";
import { ReportHeadline } from "./ReportHeadline";

/** Story-page strip under the H1: AI mark, the other headline spelled out, and the misleading-headline report. */
export function HeadlineTransparency({ headline, shortId }: { headline: HeadlineData; shortId: string }) {
  const t = useTranslations("Parity.mark");
  const original = useShowOriginal();
  const alt = hasAlternateHeadline(headline);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2">
        <HeadlineMark headline={headline} />
        <ReportHeadline shortId={shortId} aiHeadline={alt && !original} />
      </div>
      {alt && !original ? (
        <p className="ada-t-caption text-text-3">
          {t("publisherHeadline")}: <span className="text-text-2">{headline.original}</span>
        </p>
      ) : null}
    </div>
  );
}
