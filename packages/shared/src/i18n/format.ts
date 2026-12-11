const RTL_TAG = /^(ar|fa|he|ur)(-|$)/i;

export type MessageValues = Record<string, string | number>;

/**
 * Minimal ICU MessageFormat subset: `{name}`, `{n, plural, one {# x} other {# xs}}` (with `#`),
 * `{g, select, a {..} other {..}}`. Whole-sentence templates keep Turkish suffix harmony safe.
 * Unknown variables are left visible as `{name}` so missing data is noticed in QA, not hidden.
 */
export function formatMessage(template: string, values: MessageValues = {}, locale = "tr"): string {
  return render(template, values, locale, undefined);
}

function render(tpl: string, values: MessageValues, locale: string, hash: number | undefined): string {
  let out = "";
  let i = 0;
  while (i < tpl.length) {
    const ch = tpl[i] as string;
    if (ch === "#" && hash !== undefined) {
      out += new Intl.NumberFormat(locale).format(hash);
      i++;
    } else if (ch === "{") {
      const end = matchBrace(tpl, i);
      if (end < 0) return out + tpl.slice(i);
      out += renderArg(tpl.slice(i + 1, end), values, locale);
      i = end + 1;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function matchBrace(s: string, start: number): number {
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

function renderArg(body: string, values: MessageValues, locale: string): string {
  const first = body.indexOf(",");
  if (first < 0) {
    const v = values[body.trim()];
    return v === undefined
      ? `{${body.trim()}}`
      : typeof v === "number"
        ? new Intl.NumberFormat(locale).format(v)
        : RTL_TAG.test(locale)
          ? `\u2068${v}\u2069` // bidi isolate: a Latin/Turkish name must not reorder the Arabic/Persian sentence around it
          : v;
  }
  const name = body.slice(0, first).trim();
  const rest = body.slice(first + 1);
  const second = rest.indexOf(",");
  const kind = rest.slice(0, second).trim();
  const options = parseOptions(rest.slice(second + 1));
  const v = values[name];
  if (v === undefined) return `{${name}}`;
  if (kind === "plural") {
    const n = Number(v);
    const exact = options[`=${n}`];
    const branch = exact ?? options[new Intl.PluralRules(locale).select(n)] ?? options.other ?? "";
    return render(branch, values, locale, n);
  }
  if (kind === "select") return render(options[String(v)] ?? options.other ?? "", values, locale, undefined);
  return String(v);
}

function parseOptions(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i] as string)) i++;
    const keyStart = i;
    while (i < s.length && !/[\s{]/.test(s[i] as string)) i++;
    const key = s.slice(keyStart, i);
    while (i < s.length && /\s/.test(s[i] as string)) i++;
    if (s[i] !== "{") break;
    const end = matchBrace(s, i);
    if (end < 0) break;
    if (key) out[key] = s.slice(i + 1, end);
    i = end + 1;
  }
  return out;
}
