"use client";

import { brand } from "@ada/shared/brand";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import {
  addRead,
  cleanTitle,
  isReadablePath,
  READ_LOG_KEY,
  type ReadEntry,
} from "@/components/retention/brief-math";
import { usePathname } from "@/i18n/navigation";

// Loaded only when Kolay mod is on: default visitors never download the tabs.
const EasyChrome = dynamic(() => import("./EasyChrome"), { ssr: false });

function useEasyOn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(document.documentElement.getAttribute("data-easy") === "1");
    read();
    window.addEventListener("ada-easy-change", read);
    return () => window.removeEventListener("ada-easy-change", read);
  }, []);
  return on;
}

/**
 * Tiny always-on island (no UI): remembers which story pages this browser opened (localStorage, no personal
 * data: path + title) for "Okumaya devam et" and the "Bugün" progress, and mounts the Kolay mod navigation.
 */
export function EasyMount() {
  const on = useEasyOn();
  const path = usePathname();
  useEffect(() => {
    if (!isReadablePath(path)) return;
    // The title is final after hydration; wait one task so metadata has been applied.
    const id = setTimeout(() => {
      try {
        const log = JSON.parse(localStorage.getItem(READ_LOG_KEY) ?? "[]") as ReadEntry[];
        const entry: ReadEntry = {
          path,
          title: cleanTitle(document.title, brand.name),
          at: new Date().toISOString(),
        };
        localStorage.setItem(READ_LOG_KEY, JSON.stringify(addRead(Array.isArray(log) ? log : [], entry)));
      } catch {
        /* storage blocked: no shelf, nothing breaks */
      }
    }, 800);
    return () => clearTimeout(id);
  }, [path]);
  return on ? <EasyChrome /> : null;
}
