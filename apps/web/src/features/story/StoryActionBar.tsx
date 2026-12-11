"use client";

import { ALargeSmall, ArrowLeft, Bookmark, Headphones, Share2, Square } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { useRouter } from "@/i18n/navigation";
import { ShareButton } from "../common/ShareButton";
import { useHomeCopy } from "../home/use-copy";
import { useProfile } from "../profile/ProfileProvider";
import { nextTextSize, readTextSize, type TextSize, writeTextSize } from "./text-size";

/**
 * Phone story bar, always in the thumb zone and always labelled: Geri, Yazı boyutu, Kaydet, Paylaş, Dinle.
 * "Dinle" drives the page's own read-aloud button (single speech queue), mirroring its pressed state; it is hidden
 * when the browser has no speech synthesis. "Geri" goes back to the list the story was opened from.
 */
export function StoryActionBar({
  shortId,
  url,
  title,
  source,
}: {
  shortId: string;
  url: string;
  title: string;
  source: string;
}) {
  const t = useTranslations("Pages.story.bar");
  const c = useHomeCopy();
  const toast = useToast();
  const router = useRouter();
  const profile = useProfile();
  const [size, setSize] = useState<TextSize>("m");
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);

  useEffect(() => {
    setSize(readTextSize());
    const btn = document.querySelector<HTMLButtonElement>(".ada-listen");
    setCanListen(Boolean(btn));
    if (!btn) return;
    const sync = () => setListening(btn.getAttribute("aria-pressed") === "true");
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(btn, { attributes: true, attributeFilter: ["aria-pressed"] });
    return () => mo.disconnect();
  }, []);

  const saved = profile.ready && profile.isSaved("story", shortId);
  const item =
    "ada-press flex min-h-16 w-full flex-col items-center justify-start gap-0.5 px-1 pb-1.5 pt-2 text-[min(0.8125rem,3.4vw)] font-semibold leading-tight text-text-1 no-underline [&_svg]:size-6";
  const goBack = () => {
    // Same-site history entry: step back (the list keeps its scroll position); a direct visit goes to the home page.
    if (window.history.length > 1 && document.referrer.startsWith(location.origin)) router.back();
    else router.push("/");
  };

  return (
    <nav aria-label={t("label")} className="ada-storybar ada-hide-easy ada-glass ada-glass-bar md:hidden">
      <ul>
        <li>
          <button type="button" onClick={goBack} className={item}>
            <ArrowLeft aria-hidden className="rtl:-scale-x-100" />
            {c.barBack}
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={() => {
              const n = nextTextSize(size);
              setSize(n);
              writeTextSize(n);
              toast.show(t(`size.${n}`));
            }}
            className={item}
          >
            <ALargeSmall aria-hidden />
            <span className="text-center">{c.barSize}</span>
          </button>
        </li>
        <li>
          <button
            type="button"
            aria-pressed={saved}
            onClick={async () => {
              const now = await profile.toggleSave("story", shortId, "storybar");
              toast.show(now ? t("savedToast") : t("unsavedToast"));
            }}
            className={`${item} ${saved ? "text-brand-soft-text" : ""}`}
          >
            <Bookmark aria-hidden fill={saved ? "currentColor" : "none"} />
            {saved ? c.barSaved : c.barSave}
          </button>
        </li>
        <li>
          <ShareButton
            url={url}
            title={title}
            source={source}
            shortId={shortId}
            trigger={
              <button type="button" className={item}>
                <Share2 aria-hidden />
                {c.barShare}
              </button>
            }
          />
        </li>
        <li hidden={!canListen}>
          <button
            type="button"
            aria-pressed={listening}
            aria-label={listening ? c.barStop : c.barListenA11y}
            onClick={() => document.querySelector<HTMLButtonElement>(".ada-listen")?.click()}
            className={`${item} ${listening ? "text-breaking" : ""}`}
          >
            {listening ? <Square aria-hidden /> : <Headphones aria-hidden />}
            {listening ? c.barStop : c.barListen}
          </button>
        </li>
      </ul>
    </nav>
  );
}
