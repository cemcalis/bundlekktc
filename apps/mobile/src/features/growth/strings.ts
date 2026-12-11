import { split } from "@/features/strings/define";
import { registerDictionary, type TKey, useI18n } from "@/i18n";
import { growthEntries } from "./entries";

export type GKey = keyof typeof growthEntries;
const { tr, en } = split(growthEntries);
registerDictionary("tr", tr);
registerDictionary("en", en);

type Values = Record<string, string | number | boolean | null | undefined>;
export type GT = (key: GKey, values?: Values) => string;

/** Translator for the growth keys (en -> tr fallback like the rest of the app). */
export function useG(): GT & ReturnType<typeof useI18n> {
  const i = useI18n();
  const fn = (key: GKey, values?: Values) => i.t(key as unknown as TKey, values as never);
  return Object.assign(fn, i);
}
