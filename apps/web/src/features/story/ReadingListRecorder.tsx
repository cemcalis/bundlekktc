"use client";

import { useEffect } from "react";
import {
  collectList,
  isStoryPath,
  READ_DIR_KEY,
  READ_LIST_KEY,
  serialize,
  windowAround,
} from "./reading-list";

/**
 * Remembers "the list you came from": when a story link is clicked, the story links of that page (page order) are
 * saved in sessionStorage so the story page can offer previous / next. Renders nothing, adds one passive listener.
 */
export function ReadingListRecorder() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.origin !== location.origin || !isStoryPath(a.pathname)) return;
      const scope = a.closest("main") ?? document;
      const links = [...scope.querySelectorAll<HTMLAnchorElement>("a[href]")]
        .filter((x) => x.origin === location.origin && isStoryPath(x.pathname))
        .map((x) => ({
          path: x.pathname,
          title: x.querySelector("h2,h3")?.textContent || x.getAttribute("aria-label") || x.textContent || "",
        }));
      const list = windowAround(collectList(links), a.pathname);
      try {
        sessionStorage.setItem(READ_LIST_KEY, serialize(list, Date.now()));
        sessionStorage.removeItem(READ_DIR_KEY);
      } catch {
        /* storage blocked: the story page falls back to the latest list */
      }
    };
    document.addEventListener("click", onClick, { passive: true, capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, []);
  return null;
}
