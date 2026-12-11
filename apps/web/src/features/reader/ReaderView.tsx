"use client";

import { brand, type Headline as HeadlineData, type KeyPoint, type SourceRef } from "@ada/shared";
import { ArrowLeft, ExternalLink, Minus, Plus, SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Headline } from "@/components/story/Headline";
import { AiLabel } from "@/components/ui/AiLabel";
import { IconButton } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { HeadlineMark } from "../clickbait/HeadlineMark";
import {
  READER_LEADING,
  READER_SIZES,
  READER_WIDTHS,
  type ReaderPrefs,
  setReaderPrefs,
  useReaderPrefs,
} from "./prefs";

/** System serif for body copy: the Fraunces webfont ships only 600/700, which reads heavy in paragraphs. */
const SERIF_STACK = "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif";

export interface ReaderData {
  shortId: string;
  path: string;
  headline: HeadlineData;
  updatedAt: string;
  summary: { text: string; label: string; ai: boolean } | null;
  keyPoints: KeyPoint[];
  synthesis: string[];
  synthesisLabel: string | null;
  sources: { source: SourceRef; headline: string; domain: string; ctaUrl: string; rel: string }[];
  electionNotice: string | null;
  correction: { at: string; note: string } | null;
  words: number;
}

/**
 * Okuyucu: a calm reading view of OUR page content only (summary, synthesis, key points, source links).
 * It never contains a publisher's full text. Typography controls persist per browser.
 */
export function ReaderView({ data, locale }: { data: ReaderData; locale: string }) {
  const t = useTranslations("Parity.reader");
  const prefs = useReaderPrefs();
  const [open, setOpen] = useState(false);
  const minutes = Math.max(1, Math.round(data.words / 200));
  const font = prefs.face === "serif" ? SERIF_STACK : "var(--ada-font-sans)";
  const size = READER_SIZES[prefs.size] ?? 18;

  return (
    <article
      data-testid="reader"
      className="mx-auto flex w-full flex-col gap-6 px-4 py-4 md:py-8"
      style={{ maxWidth: READER_WIDTHS[prefs.width] }}
    >
      <div className="flex items-center justify-between gap-2">
        <Link
          href={data.path}
          className="ada-t-label-sm inline-flex min-h-11 items-center gap-1.5 text-text-2 hover:text-text-1"
        >
          <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
          {t("back")}
        </Link>
        <IconButton
          label={t("controls")}
          pressed={open}
          onClick={() => setOpen((v) => !v)}
          tone="raised"
          aria-expanded={open}
          aria-controls="reader-controls"
        >
          <SlidersHorizontal aria-hidden className="size-5" />
        </IconButton>
      </div>

      {open ? <Controls prefs={prefs} /> : null}

      <header className="flex flex-col gap-3">
        <p className="ada-t-caption text-text-3 tabular-nums">
          {formatDateTime(data.updatedAt, locale)} · {t("minutes", { n: String(minutes) })}
        </p>
        <Headline headline={data.headline} as="h1" className="ada-t-h1 text-balance" />
        <div>
          <HeadlineMark headline={data.headline} />
        </div>
      </header>

      {data.electionNotice ? (
        <p role="note" className="ada-t-body-sm rounded-md border border-info bg-info-soft p-3 text-info">
          {data.electionNotice}
        </p>
      ) : null}

      <div
        className="flex flex-col gap-5 text-text-1"
        style={{ fontFamily: font, fontSize: size, lineHeight: READER_LEADING[prefs.leading] ?? 1.65 }}
      >
        {data.summary ? (
          <section className="flex flex-col gap-2">
            {data.summary.ai ? (
              <div>
                <AiLabel label={data.summary.label} compact />
              </div>
            ) : null}
            <p className="font-semibold" style={{ fontSize: "1.08em" }}>
              {data.summary.text}
            </p>
          </section>
        ) : null}

        {data.keyPoints.length > 0 ? (
          <section aria-labelledby="r-points">
            <h2 id="r-points" className="ada-t-h3 mb-2" style={{ fontFamily: "var(--ada-font-display)" }}>
              {t("keyPoints")}
            </h2>
            <ul className="flex list-disc flex-col gap-2 ps-5 marker:text-text-3">
              {data.keyPoints.map((p) => (
                <li key={p.text.slice(0, 40)}>{p.text}</li>
              ))}
            </ul>
          </section>
        ) : null}

        {data.synthesis.map((p) => (
          <p key={p.slice(0, 40)}>{p}</p>
        ))}
        {data.synthesisLabel && data.synthesis.length > 0 ? (
          <div>
            <AiLabel label={data.synthesisLabel} compact />
          </div>
        ) : null}

        {data.correction ? (
          <p className="ada-t-body-sm rounded-md bg-bg-sunken p-3 text-text-2">{data.correction.note}</p>
        ) : null}
      </div>

      <p className="ada-t-caption rounded-md bg-bg-sunken p-3 text-text-2">
        {t("note", { brand: brand.name })}
      </p>

      <section aria-labelledby="r-sources" className="flex flex-col gap-3">
        <h2 id="r-sources" className="ada-t-h3">
          {t("sourcesHeading")}
        </h2>
        <ul className="flex flex-col divide-y divide-border rounded-lg ada-card px-4">
          {data.sources.map((s) => (
            <li key={s.ctaUrl} className="flex flex-col gap-1 py-3">
              <span className="ada-t-label-sm text-text-2">{s.source.name}</span>
              <span className="ada-t-body-sm text-text-1">{s.headline}</span>
              <a
                href={s.ctaUrl}
                rel={s.rel}
                target="_blank"
                className="ada-t-label-sm inline-flex min-h-11 items-center gap-1 text-brand underline-offset-4 hover:underline"
              >
                {t("readOriginal")}: {s.domain}
                <ExternalLink aria-hidden className="size-3.5" />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

function Controls({ prefs }: { prefs: ReaderPrefs }) {
  const t = useTranslations("Parity.reader");
  const max = READER_SIZES.length - 1;
  return (
    <section
      id="reader-controls"
      aria-label={t("controls")}
      className={cn("flex flex-col gap-4 rounded-lg ada-card p-4 shadow-e1")}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="ada-t-label">{t("fontSize")}</span>
        <div className="flex items-center gap-1">
          <IconButton
            label={t("smaller")}
            tone="raised"
            disabled={prefs.size <= 0}
            onClick={() => setReaderPrefs({ size: prefs.size - 1 })}
          >
            <Minus aria-hidden className="size-5" />
          </IconButton>
          <span className="ada-t-label-sm w-12 text-center tabular-nums" aria-live="polite">
            {READER_SIZES[prefs.size]} px
          </span>
          <IconButton
            label={t("larger")}
            tone="raised"
            disabled={prefs.size >= max}
            onClick={() => setReaderPrefs({ size: prefs.size + 1 })}
          >
            <Plus aria-hidden className="size-5" />
          </IconButton>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="ada-t-label">{t("face")}</span>
        <Segmented<"serif" | "sans">
          size="sm"
          label={t("face")}
          value={prefs.face}
          onChange={(face) => setReaderPrefs({ face })}
          options={[
            { value: "serif", label: t("serif") },
            { value: "sans", label: t("sans") },
          ]}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="ada-t-label">{t("width")}</span>
        <Segmented<"narrow" | "normal" | "wide">
          size="sm"
          label={t("width")}
          value={prefs.width}
          onChange={(width) => setReaderPrefs({ width })}
          options={[
            { value: "narrow", label: t("narrow") },
            { value: "normal", label: t("normal") },
            { value: "wide", label: t("wide") },
          ]}
        />
      </div>
      <button
        type="button"
        onClick={() => setReaderPrefs("reset")}
        className="ada-t-label-sm self-start text-text-2 underline underline-offset-4 hover:text-text-1"
      >
        {t("reset")}
      </button>
    </section>
  );
}
