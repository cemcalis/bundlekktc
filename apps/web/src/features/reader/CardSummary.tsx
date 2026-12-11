"use client";

import type { StoryCard } from "@ada/shared";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Lightbulb, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { AiLabel } from "@/components/ui/AiLabel";
import { AiOrbit } from "@/components/ui/AiOrbit";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Overlay";
import { Skeleton } from "@/components/ui/Skeleton";
import { getBrowserApi } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { HeadlineMark } from "../clickbait/HeadlineMark";

/**
 * "Özet" pill on every card: opens a sheet with the AI summary (or the extractive teaser when AI is not
 * allowed for the story), the key points and "Bu haber neden önemli?". Detail is fetched on first open through
 * the existing on-demand AI path of GET /v1/stories/{id}; nothing is requested while the sheet is closed.
 */
export function CardSummary({
  story,
  onImage = false,
}: {
  story: Pick<StoryCard, "shortId" | "slug" | "path" | "headline" | "teaser">;
  onImage?: boolean;
}) {
  const t = useTranslations("Parity.summary");
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["story-detail", story.shortId],
    queryFn: ({ signal }) => getBrowserApi().story(story.shortId, { signal }),
    enabled: open,
    staleTime: 300_000,
    retry: 1,
  });
  const d = q.data;
  const ai = d?.summary.state === "ok" && d.summary.text ? d.summary : null;
  const why = d?.whyItMatters?.state === "ok" && d.whyItMatters.text ? d.whyItMatters : null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={t("pillLabel", { title: story.headline.text })}
          data-testid="summary-pill"
          className={cn(
            "ada-t-label-sm ada-hit relative z-10 inline-flex min-h-6 items-center gap-1 rounded-pill px-2 py-0.5 transition-colors",
            onImage
              ? "bg-white/15 text-white hover:bg-white/25"
              : "bg-brand-soft text-brand-soft-text hover:opacity-90",
            "after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']",
          )}
        >
          <Sparkles aria-hidden className="size-3" />
          {t("pill")}
        </button>
      </DialogTrigger>
      <DialogContent
        title={t("sheetTitle")}
        footer={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href={story.path} block>
              {t("openStory")}
            </ButtonLink>
            <ButtonLink
              href={`/okuyucu/${story.slug}-${story.shortId}`}
              variant="secondary"
              block
              icon={<BookOpen aria-hidden className="size-4" />}
            >
              {t("reader")}
            </ButtonLink>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="ada-t-label text-text-1">{(d?.headline ?? story.headline).text}</p>
          <div>
            <HeadlineMark headline={d?.headline ?? story.headline} />
          </div>
          {q.isPending ? (
            <div className="flex flex-col gap-3">
              <AiOrbit label={t("loading")} />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-4/5" />
            </div>
          ) : q.isError && !d ? (
            <div className="flex flex-col items-start gap-2">
              <p className="ada-t-body-sm text-text-2">{t("error")}</p>
              <p className="ada-t-body-sm text-text-1">{story.teaser}</p>
              <Button size="sm" variant="secondary" onClick={() => void q.refetch()}>
                {t("retry")}
              </Button>
            </div>
          ) : (
            <>
              <section className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {ai ? (
                    <AiLabel label={ai.label} compact />
                  ) : (
                    <span className="ada-t-caption text-text-2">{t("extractive")}</span>
                  )}
                </div>
                <p className="ada-t-body-lg" data-testid="summary-text">
                  {ai?.text ?? d?.teaser ?? story.teaser}
                </p>
              </section>
              {d && d.keyPoints.length > 0 ? (
                <ul className="flex list-disc flex-col gap-1.5 ps-5 marker:text-text-3">
                  {d.keyPoints.map((p) => (
                    <li key={p.text.slice(0, 40)} className="ada-t-body-sm">
                      {p.text}
                    </li>
                  ))}
                </ul>
              ) : null}
              <section
                aria-labelledby={`why-${story.shortId}`}
                className="rounded-lg bg-brand-soft p-4 text-brand-soft-text"
              >
                <h3
                  id={`why-${story.shortId}`}
                  className="ada-t-label mb-1.5 inline-flex items-center gap-1.5"
                >
                  <Lightbulb aria-hidden className="size-4" />
                  {t("why")}
                </h3>
                {why ? (
                  <>
                    <p className="ada-t-body-sm">{why.text}</p>
                    <div className="mt-2">
                      <AiLabel label={why.label} compact />
                    </div>
                  </>
                ) : (
                  <p className="ada-t-body-sm opacity-80">{t("whyNone")}</p>
                )}
              </section>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
