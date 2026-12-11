import { brand, dictionaries, fallbackChain } from "@ada/shared";
import { dirOf } from "./locales";

export type MessageTree = { [key: string]: string | MessageTree };

function isTree(v: unknown): v is MessageTree {
  return typeof v === "object" && v !== null;
}

/**
 * next-intl forbids "." inside message keys, @ada/shared dictionaries are flat ("tab.akis").
 * `nestMessages` turns "a.b.c" into nested objects. When a key is both a leaf and a namespace
 * (e.g. "settings.theme" and "settings.theme.system") the leaf text moves to `_`.
 * `{brand}` is substituted here so every message can use it.
 */
export function nestMessages(flat: Record<string, string | undefined>, brandName: string = brand.name) {
  const root: MessageTree = {};
  for (const [key, raw] of Object.entries(flat)) {
    if (raw === undefined) continue;
    const text = raw.replaceAll("{brand}", brandName);
    const parts = key.split(".");
    let node = root;
    for (const [i, part] of parts.entries()) {
      const last = i === parts.length - 1;
      const cur = node[part];
      if (last) {
        if (isTree(cur)) cur._ = text;
        else node[part] = text;
      } else if (isTree(cur)) {
        node = cur;
      } else {
        const next: MessageTree = cur === undefined ? {} : { _: cur };
        node[part] = next;
        node = next;
      }
    }
  }
  return root;
}

/** Deep merge: `over` wins. Neither input is mutated. */
export function mergeMessages(base: MessageTree, over: MessageTree): MessageTree {
  const out: MessageTree = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] = isTree(v) && isTree(b) ? mergeMessages(b, v) : isTree(v) ? mergeMessages({}, v) : v;
  }
  return out;
}

function substituteBrand(tree: MessageTree, brandName: string): MessageTree {
  const out: MessageTree = {};
  for (const [k, v] of Object.entries(tree)) {
    out[k] = isTree(v) ? substituteBrand(v, brandName) : v.replaceAll("{brand}", brandName);
  }
  return out;
}

/**
 * Final messages for a locale: for each code in the fallback chain (tr, en, then the locale itself,
 * so the requested locale wins) merge `@ada/shared` dictionaries with the app-local JSON.
 */
const isolate = (tree: MessageTree): MessageTree =>
  Object.fromEntries(
    Object.entries(tree).map(([k, v]) => [k, isTree(v) ? isolate(v) : `\u2066${v}\u2069`]), // LRI ... PDI
  );

export function buildMessages(
  locale: string,
  local: Partial<Record<string, MessageTree>>,
  shared: Partial<Record<string, Partial<Record<string, string>>>> = dictionaries,
): MessageTree {
  let out: MessageTree = {};
  // en/tr text that stands in for a missing translation is wrapped as one LTR run inside RTL pages
  const wrap = dirOf(locale) === "rtl";
  for (const code of [...fallbackChain(locale)].reverse()) {
    const fallback = wrap && code !== locale;
    const layer = (t: MessageTree) => (fallback ? isolate(t) : t);
    out = mergeMessages(out, layer(nestMessages(shared[code] ?? {})));
    const l = local[code];
    if (l) out = mergeMessages(out, layer(substituteBrand(l, brand.name)));
  }
  return out;
}
