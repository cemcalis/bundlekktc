import { split } from "@/features/strings/define";
import { registerDictionary, type TKey, useI18n } from "@/i18n";
import { rhEntries } from "./strings-data";

export type RHKey = keyof typeof rhEntries;
const { tr, en } = split(rhEntries);
registerDictionary("tr", tr);
registerDictionary("en", en);

type Values = Record<string, string | number | boolean | null | undefined>;
export type RH = (key: RHKey | TKey, values?: Values) => string;

/** Translator for the reader/home strings (falls back en -> tr like the rest of the app). */
export function useRH(): RH & ReturnType<typeof useI18n> {
  const i = useI18n();
  const fn = (key: RHKey | TKey, values?: Values) => i.t(key as TKey, values as never);
  return Object.assign(fn, i);
}
