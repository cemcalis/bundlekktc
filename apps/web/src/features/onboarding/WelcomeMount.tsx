"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { shouldShowWelcome, WELCOME_KEY } from "./welcome";

const WelcomeCard = dynamic(() => import("./WelcomeCard"), { ssr: false });

/** First visit only: waits for a scroll or six calm seconds, then offers the short setup (see WelcomeCard). */
export function WelcomeMount() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let welcomed = false;
    try {
      welcomed = localStorage.getItem(WELCOME_KEY) === "1";
    } catch {
      welcomed = true; // no storage: never nag
    }
    if (welcomed) return;
    const t0 = performance.now();
    const check = () => {
      if (
        shouldShowWelcome({
          welcomed: false,
          scrolledPx: window.scrollY,
          msSinceLoad: performance.now() - t0,
        })
      ) {
        setOpen(true);
        cleanup();
      }
    };
    const timer = setTimeout(check, 6000);
    window.addEventListener("scroll", check, { passive: true });
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", check);
    };
    return cleanup;
  }, []);
  return open ? <WelcomeCard onClose={() => setOpen(false)} /> : null;
}
