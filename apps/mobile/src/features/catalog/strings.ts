import { split } from "@/features/strings/define";
import { registerDictionary, type TKey, useI18n } from "@/i18n";
import { pEntries } from "./strings-data";

export type PKey = keyof typeof pEntries;
const { tr, en } = split(pEntries);
registerDictionary("tr", tr);
registerDictionary("en", en);

type Values = Record<string, string | number | boolean | null | undefined>;
export type PT = (key: PKey | TKey, values?: Values) => string;

/** Translator for this package's keys (falls back en -> tr like the rest of the app). */
export function usePT(): PT & ReturnType<typeof useI18n> {
  const i = useI18n();
  const fn = (key: PKey | TKey, values?: Values) => i.t(key as TKey, values as never);
  return Object.assign(fn, i);
}
