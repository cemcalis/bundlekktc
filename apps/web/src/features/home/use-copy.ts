"use client";

import { useLocale } from "next-intl";
import { getHomeCopy, type HomeCopy } from "./copy";

export function useHomeCopy(): HomeCopy {
  return getHomeCopy(useLocale());
}
