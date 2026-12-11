"use client";

import { useLocale } from "next-intl";
import { type Copy, getCopy } from "./copy";

export function useCopy(): Copy {
  return getCopy(useLocale());
}
