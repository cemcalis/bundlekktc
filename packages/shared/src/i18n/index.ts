import { brand } from "../brand";
import { ar } from "./dictionaries/ar";
import { de } from "./dictionaries/de";
import { el } from "./dictionaries/el";
import { en } from "./dictionaries/en";
import { fa } from "./dictionaries/fa";
import { fr } from "./dictionaries/fr";
import { ru } from "./dictionaries/ru";
import { type MessageKey, tr } from "./dictionaries/tr";
import { formatMessage, type MessageValues } from "./format";
import { fallbackChain, localeMeta } from "./locales";

export * from "./format";
export * from "./locales";
export * from "./hint";
export * from "./names";
export type { MessageKey };

export type Dictionary = Record<MessageKey, string>;

/**
 * Registered dictionaries. Adding a locale = add `dictionaries/<code>.ts` (Partial is fine, missing
 * keys fall back user -> en -> tr), register it here, flip `complete` in locales.ts.
 */
export const dictionaries: Partial<Record<string, Partial<Dictionary>>> = { tr, en, de, ru, ar, fa, el, fr };

export type Translator = (key: MessageKey, values?: MessageValues) => string;

export function createTranslator(
  locale: string,
  extra: Partial<Record<string, Partial<Dictionary>>> = dictionaries,
): Translator & { locale: string; dir: "ltr" | "rtl" } {
  const chain = fallbackChain(locale);
  const intl = localeMeta(locale).intl;
  const t: Translator = (key, values) => {
    for (const code of chain) {
      const msg = extra[code]?.[key];
      if (msg !== undefined) return formatMessage(msg, { brand: brand.name, ...values }, intl);
    }
    return key;
  };
  return Object.assign(t, { locale, dir: localeMeta(locale).dir });
}
