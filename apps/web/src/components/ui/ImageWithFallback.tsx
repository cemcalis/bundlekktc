// biome-ignore-all lint/a11y/useAriaPropsSupportedByRole: aria props are valid on the roles/landmarks used; Biome role inference is conservative
"use client";

import type { CategorySlug, ImageRef } from "@ada/shared";
import { Eye } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { preconnect } from "react-dom";
import { thumbHashToAverageRGBA } from "thumbhash";
import { cn } from "@/lib/cn";
import { CategoryArt } from "./CategoryArt";

/** Absolute http(s) origin of an image URL, or null for same-origin/relative URLs. */
function originOf(src: string): string | null {
  if (!/^https?:\/\//i.test(src)) return null;
  try {
    return new URL(src).origin;
  } catch {
    return null;
  }
}

/**
 * Placeholder = flat average colour. The full thumbhash -> PNG data-URL decode used to run again on
 * every hydrated card (TBT on home); the average colour is a few multiplications and the image
 * fades in over it. The server HTML already contains this exact inline colour (no hydration work).
 */
function placeholderStyle(image: ImageRef): React.CSSProperties {
  if (image.dominantColor) return { backgroundColor: image.dominantColor };
  if (image.thumbhash) {
    try {
      const bytes = Uint8Array.from(atob(image.thumbhash), (c) => c.charCodeAt(0));
      const { r, g, b } = thumbHashToAverageRGBA(bytes);
      return { backgroundColor: `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})` }; // ada-allow-color: image's own thumbhash average
    } catch {
      /* fall through */
    }
  }
  return { backgroundColor: "var(--ada-skeleton-base)" };
}

/** Category-art placeholder (no image, or the image failed). Translations live here, not in every card's image. */
function FailedArt({
  className,
  style,
  category,
  failed,
}: {
  className: string;
  style?: React.CSSProperties;
  category: CategorySlug;
  failed: boolean;
}) {
  const t = useTranslations("Ui");
  return (
    <div
      className={className}
      style={style}
      role={failed ? "img" : undefined}
      aria-label={failed ? t("image.decorative") : undefined}
    >
      <CategoryArt category={category} />
    </div>
  );
}

/** "Tap to show" cover for sensitive images (rare): keeps `useTranslations("sensitive")` off the common path. */
function RevealButton({ onReveal }: { onReveal: () => void }) {
  const ts = useTranslations("sensitive");
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onReveal();
      }}
      className="absolute inset-0 z-10 flex items-center justify-center bg-overlay"
    >
      <span className="inline-flex min-h-11 items-center gap-2 rounded-pill bg-surface px-4 text-sm font-semibold text-text-1 shadow-e2">
        <Eye aria-hidden className="size-4" />
        {ts("tapToShow")}
      </span>
    </button>
  );
}

/**
 * Story/article media. Keeps the aspect box (no CLS), shows thumbhash / dominant colour while the
 * image loads, `srcset`/`sizes` from the API's signed proxy, lazy by default, `priority` for LCP.
 * No image or a failed load -> generative category art. Sensitive images are blurred until tapped.
 * The <img> is in the server HTML (crawlable); JS only adds error handling and the reveal.
 */
export function ImageWithFallback({
  image,
  category,
  sizes = "(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw",
  priority = false,
  lowPriority = false,
  ratio = "16 / 10",
  className,
  imgClassName,
  alt,
  rounded = true,
  fill = false,
}: {
  image: ImageRef | null;
  category: CategorySlug;
  sizes?: string;
  priority?: boolean;
  /** Peeking/secondary images: hint "low" so they never compete with the LCP image for bandwidth. */
  lowPriority?: boolean;
  /** CSS aspect-ratio value; "auto" lets the parent size the box. */
  ratio?: string;
  className?: string;
  imgClassName?: string;
  alt?: string;
  rounded?: boolean;
  /** Fill the positioned parent (absolute inset-0) instead of using the aspect ratio. */
  fill?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  // LCP image on another origin (API image proxy / CDN): open the connection from <head> (React hoists it).
  if (priority && image) {
    const origin = originOf(image.src);
    if (origin) preconnect(origin);
  }
  const style = useMemo(() => (image ? placeholderStyle(image) : undefined), [image]);

  // The image may have errored before hydration attached onError.
  useEffect(() => {
    const el = ref.current;
    if (el?.complete && el.naturalWidth === 0) setFailed(true);
  }, []);

  const box = cn(
    "overflow-hidden bg-skeleton-base",
    fill ? "absolute inset-0" : "relative",
    rounded && "rounded-[inherit]",
    className,
  );
  const boxStyle = fill || ratio === "auto" ? undefined : { aspectRatio: ratio };

  if (!image || failed) {
    return <FailedArt className={box} style={boxStyle} category={category} failed={failed} />;
  }
  const blurred = image.sensitive && !revealed;
  return (
    <div className={box} style={{ ...boxStyle, ...style }}>
      {/* biome-ignore lint/performance/noImgElement: signed proxy URLs + API-provided srcset */}
      <img
        ref={ref}
        src={image.src}
        srcSet={image.srcset ?? undefined}
        sizes={image.srcset ? sizes : undefined}
        width={image.width}
        height={image.height}
        alt={alt ?? image.alt}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : lowPriority ? "low" : "auto"}
        decoding={priority ? "sync" : "async"}
        onError={() => setFailed(true)}
        className={cn(
          "size-full object-cover transition-[filter] duration-[var(--ada-dur-slow)]",
          blurred && "scale-110 blur-2xl",
          imgClassName,
        )}
      />
      {blurred ? <RevealButton onReveal={() => setRevealed(true)} /> : null}
    </div>
  );
}
