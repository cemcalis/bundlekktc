import { foldTr } from "@ada/shared";

/**
 * Small Turkish helpers for text the pipeline writes itself (attributions) or repairs after a model: the 8B model
 * gets "Haberler.com'ya göre" and "Sözcü'a göre" wrong often enough that a deterministic fix is worth having.
 */
const BACK = new Set(["a", "ı", "o", "u"]);
const FRONT = new Set(["e", "i", "ö", "ü"]);
const VOWELS = new Set([...BACK, ...FRONT]);
/** Foreign outlet names whose last syllable we cannot pronounce reliably: attribution falls back to "X haberine göre". */
const FOREIGN_LAST = new Set(
  "news mail times post english guardian independent today herald journal bbc cnn".split(" "),
);

/** Last vowel of the spoken name ("Haberler.com" is read "haberler kom", digits are ignored). */
function lastVowel(name: string): string | null {
  const spoken = name
    .toLocaleLowerCase("tr")
    .replace(/\.com\b/gu, " kom")
    .replace(/\.[a-z]{2,3}\b/gu, " ");
  for (let i = spoken.length - 1; i >= 0; i--) {
    const ch = spoken[i] as string;
    if (VOWELS.has(ch)) return ch;
  }
  return null;
}

const endsWithVowel = (name: string): boolean => {
  const c =
    name
      .trim()
      .toLocaleLowerCase("tr")
      .replace(/\.com$/u, "m")
      .at(-1) ?? "";
  return VOWELS.has(c);
};

/** True when the dative suffix of this outlet name cannot be derived with confidence. */
export function unsafeForSuffix(name: string): boolean {
  const last =
    foldTr(name)
      .split(/[^a-z0-9]+/u)
      .filter(Boolean)
      .at(-1) ?? "";
  return /\d$/u.test(name.trim()) || FOREIGN_LAST.has(last) || lastVowel(name) === null;
}

/** "Sözcü'ye", "Haberler.com'a", "Anadolu Ajansı'na", "Habertürk'e". Names that cannot be inflected safely return null. */
export function dative(name: string): string | null {
  const n = name.trim();
  if (!n || unsafeForSuffix(n)) return null;
  const v = lastVowel(n) as string;
  const vowel = BACK.has(v) ? "a" : "e";
  const words = n.split(/\s+/u);
  const lastWord = (words.at(-1) ?? "").toLocaleLowerCase("tr");
  // possessive compounds ("Anadolu Ajansı", "Halkın Sesi", "Kıbrıs Gazetesi") take a buffer n
  const possessive = words.length >= 2 && /s[ıiuü]$/u.test(lastWord);
  const buffer = possessive ? "n" : endsWithVowel(n) ? "y" : "";
  return `${n}'${buffer}${vowel}`;
}

/** Rewrites "<known outlet>'<wrong dative> göre" into the correct form. Unknown names and foreign outlets are left alone. */
export function fixAttributionSuffixes(text: string, outletNames: string[]): string {
  let t = text;
  for (const name of new Set(outletNames)) {
    const d = dative(name);
    if (!d) continue;
    const esc = name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    t = t.replace(new RegExp(`${esc}['’](?:[yn]?[ae])(?=\\s+göre)`, "gu"), d);
  }
  return t;
}
