import { registerDictionary, type TKey, useI18n } from "@/i18n";
import { askStrings } from "./ask";
import { commonStrings } from "./common";
import { type Entries, split } from "./define";
import { digestStrings } from "./digest";
import { discoverStrings } from "./discover";
import { feedStrings } from "./feed";
import { libraryStrings } from "./library";
import { onboardingStrings } from "./onboarding";
import { pushStrings } from "./push";
import { rehberStrings } from "./rehber";
import { searchStrings } from "./search";
import { settingsStrings } from "./settings";
import { shareStrings } from "./share";
import { storyStrings } from "./story";
import { widgetStrings } from "./widgets";

const all = {
  ...commonStrings,
  ...feedStrings,
  ...storyStrings,
  ...shareStrings,
  ...askStrings,
  ...searchStrings,
  ...discoverStrings,
  ...rehberStrings,
  ...digestStrings,
  ...libraryStrings,
  ...settingsStrings,
  ...onboardingStrings,
  ...pushStrings,
  ...widgetStrings,
} satisfies Entries;

export type FKey = keyof typeof all;
const { tr, en } = split(all);
registerDictionary("tr", tr);
registerDictionary("en", en);

type Values = Record<string, string | number | boolean | null | undefined>;
export type FT = (key: FKey | TKey, values?: Values) => string;

/** Translator that knows both the foundation keys and this package's keys. */
export function useT(): FT & ReturnType<typeof useI18n> {
  const i = useI18n();
  const fn = (key: FKey | TKey, values?: Values) => i.t(key as TKey, values as never);
  return Object.assign(fn, i);
}
