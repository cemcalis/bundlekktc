"use client";

import { decidePrompt, type PromptDecision } from "@ada/shared";
import { useEffect, useRef, useState } from "react";
import { useEasy } from "@/features/settings/easy-store";
import { usePathname } from "@/i18n/navigation";
import { useWebEnv } from "./env";
import { GuideSheet } from "./GuideSheet";
import { PromptCard } from "./PromptView";
import { useSignedIn } from "./session";
import { growthSeed, isSessionShown, loadGrowth, shownPrompt } from "./store";
import { useStoryContext } from "./story-context";
import { surfaceOf } from "./surface";

/** True once the reader has scrolled past the first screen (stories only use it). */
function useScrolledPast(on: boolean): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    setPast(false);
    if (!on) return;
    const h = () => {
      if (scrollY > innerHeight * 0.9) {
        setPast(true);
        removeEventListener("scroll", h);
      }
    };
    addEventListener("scroll", h, { passive: true });
    h();
    return () => removeEventListener("scroll", h);
  }, [on]);
  return past;
}

/**
 * Passive invitation slot. `inline` sits between feed items (cards only); `footer` sits above the page footer (slim
 * banner, or the calm note in Kolay mod). Both ask the same rules engine; at most one prompt is shown per session, the
 * footer waits a little longer so an inline slot on the same page wins. 404, legal, settings and admin never show one.
 */
export function GrowthSlot({ kind }: { kind: "inline" | "footer" }) {
  const pathname = usePathname();
  const surface = surfaceOf(pathname);
  const env = useWebEnv();
  const easy = useEasy().enabled;
  const signedIn = useSignedIn();
  const story = useStoryContext();
  const past = useScrolledPast(surface === "story");
  const [decision, setDecision] = useState<PromptDecision | null>(null);
  const [guide, setGuide] = useState(false);
  const mark = useRef<HTMLElement | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page starts a fresh decision; the engine reads the rest on demand
  useEffect(() => {
    setDecision(null);
    if (surface === "story" && !past) return;
    const id = setTimeout(
      () => {
        if (isSessionShown() || document.querySelector("[data-growth-off]")) return;
        // never move what the reader is looking at (CLS): the slot must still be below the visible area
        if (mark.current && mark.current.getBoundingClientRect().top < innerHeight + 80) return;
        const d = decidePrompt(
          loadGrowth(),
          {
            platform: "web",
            surface,
            trigger: surface === "story" ? "read" : "visit",
            easy,
            standalone: env.standalone,
            canInstall: env.canInstall,
            iosSafari: env.iosSafari,
            mobileBrowser: env.mobileBrowser && !!process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL,
            signedIn,
            pastFirstScreen: past,
            storyHasTimeline: story.hasTimeline,
            seed: growthSeed(),
          },
          Date.now(),
        );
        if (!d) return;
        const ok =
          kind === "inline"
            ? d.placement === "card"
            : d.placement !== "sheet" &&
              !(d.placement === "card" && document.querySelector("[data-growth-inline]"));
        if (!ok) return;
        shownPrompt(d, surface);
        setDecision(d);
      },
      kind === "inline" ? 1800 : 2600,
    );
    return () => clearTimeout(id);
  }, [
    pathname,
    past,
    kind,
    easy,
    env.standalone,
    env.canInstall,
    env.iosSafari,
    env.mobileBrowser,
    signedIn,
    story.hasTimeline,
    surface,
  ]);

  const Tag = kind === "inline" ? "li" : "div";
  return (
    <>
      {decision ? (
        <Tag
          data-growth-inline={kind === "inline" ? "" : undefined}
          className={kind === "footer" ? "ada-container pb-4" : "col-span-full"}
        >
          <PromptCard
            decision={decision}
            surface={surface}
            env={env}
            tone={kind === "footer" ? (easy ? "note" : "banner") : "card"}
            onClose={() => setDecision(null)}
            onGuide={() => setGuide(true)}
          />
        </Tag>
      ) : (
        // zero-size marker (absolute: no grid gap, no layout) used to check that nothing visible will move
        <Tag
          ref={mark as never}
          aria-hidden
          className="pointer-events-none absolute size-0 overflow-hidden"
        />
      )}
      <GuideSheet open={guide} onOpenChange={setGuide} ios={env.iosSafari} />
    </>
  );
}
