"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { READ_LOG_KEY } from "./brief-math";
import type { BriefItem } from "./HomeShelves";

const HomeShelves = dynamic(() => import("./HomeShelves"), { ssr: false });

/**
 * Loads the returning-reader shelves only for browsers that already read something (a synchronous
 * localStorage check, no import): first-time visitors, crawlers and the Lighthouse run download nothing extra.
 */
export function HomeShelvesMount({ brief }: { brief: BriefItem[] }) {
  const [returning, setReturning] = useState(false);
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(READ_LOG_KEY) ?? "[]");
      if (!Array.isArray(v) || v.length === 0) return;
      const run = () => setReturning(true);
      if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 3000 });
      else setTimeout(run, 1500);
    } catch {
      /* storage blocked */
    }
  }, []);
  return returning ? <HomeShelves brief={brief} /> : null;
}
