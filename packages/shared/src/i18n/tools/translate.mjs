// Offline-first translator for app-local strings using the local Ollama server (no paid API).
// node packages/shared/src/i18n/tools/translate.mjs [--locales de,fr] [--limit N] [--embed]
// Reads .tmp/languages/source.json (collect.mjs), writes .tmp/languages/cache/<code>.json
//   { "<en text>": { t: "<translation>", ok: true|false, why?: "<reason>", cos?: number } }
// Resumable: finished entries are skipped. Concurrency 1, temperature 0.2, thinking off.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { OVERRIDES } from "./overrides.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const dir = join(root, ".tmp/languages");
mkdirSync(join(dir, "cache"), { recursive: true });
const OLLAMA = "http://127.0.0.1:11434";
const MODEL = "qwen3:8b";
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const LOCALES = opt("locales", "de,fr,ru,el,ar,fa").split(",");
const LIMIT = Number(opt("limit", "0"));

const LANG = {
  de: ["German", "formal address (Sie), no gender stars"],
  fr: ["French", "formal address (vous)"],
  ru: ["Russian", "polite plural address (вы, lowercase)"],
  el: ["Modern Greek (monotonic)", "polite plural address"],
  ar: [
    "Modern Standard Arabic",
    "neutral MSA, Arabic script only, keep Western digits and placeholders as they are",
  ],
  fa: [
    "Persian (Farsi, Iran)",
    "formal register, Persian script and Persian orthography (ی ک), keep Western digits and placeholders as they are",
  ],
};
const SCRIPT = { ru: /[Ѐ-ӿ]/, el: /[Ͱ-Ͽ]/, ar: /[؀-ۿ]/, fa: /[؀-ۿ]/ };
const KEEP =
  "Ada, KKTC, Lefkoşa, Girne, Gazimağusa, Güzelyurt, İskele, Lefke, Famagusta-style exonyms are NOT allowed (use the Turkish names exactly as written), Instagram, WhatsApp, iOS, Android, Safari, Chrome, Wi-Fi, PDF, JSON, AI";
const GLOSS = {
  de: "Daily Digest=Tagesüberblick; Easy mode=Einfacher Modus; Home Screen=Home-Bildschirm; Lock Screen=Sperrbildschirm; Northern Cyprus=Nordzypern; widget=Widget; feed=Feed; passkey=Passkey; Short=Kompakt; saved stories=gespeicherte Nachrichten",
  fr: "Daily Digest=Briefing du jour; Easy mode=Mode simple; Home Screen=écran d'accueil; Lock Screen=écran verrouillé; Northern Cyprus=Chypre du Nord; widget=widget; feed=fil; passkey=clé d'accès; Short=En bref; saved stories=articles enregistrés",
  ru: "Daily Digest=Сводка дня; Easy mode=Простой режим; Home Screen=Главный экран; Lock Screen=Экран блокировки; Northern Cyprus=Северный Кипр; widget=виджет; feed=лента; passkey=ключ доступа; Short=Кратко; saved stories=сохранённые новости",
  el: "Daily Digest=Ημερήσια ενημέρωση; Easy mode=Απλή λειτουργία; Home Screen=Αρχική οθόνη; Lock Screen=Οθόνη κλειδώματος; Northern Cyprus=Βόρεια Κύπρος; widget=γραφικό στοιχείο (widget); feed=ροή; passkey=κλειδί πρόσβασης; Short=Σύνοψη; saved stories=αποθηκευμένα άρθρα",
  ar: "Daily Digest=موجز اليوم; Easy mode=الوضع المبسّط; Home Screen=الشاشة الرئيسية; Lock Screen=شاشة القفل; Northern Cyprus=شمال قبرص; widget=ويدجت; feed=الأخبار; passkey=مفتاح المرور; Short=موجز; saved stories=الأخبار المحفوظة",
  fa: "Daily Digest=خلاصه امروز; Easy mode=حالت ساده; Home Screen=صفحه اصلی; Lock Screen=صفحه قفل; Northern Cyprus=شمال قبرس; widget=ویجت; feed=خبرها; passkey=کلید عبور; Short=خلاصه; saved stories=خبرهای ذخیره‌شده",
};
const PLURAL_CATS = Object.fromEntries(
  LOCALES.map((l) => [
    l,
    new Intl.PluralRules(l).resolvedOptions().pluralCategories.filter((c) => c !== "many" || l !== "fr"),
  ]),
);

const src = JSON.parse(readFileSync(join(dir, "source.json"), "utf8"));
const pairs = new Map(); // en -> tr
for (const sec of ["web", "mobile"])
  for (const [k, en] of Object.entries(src[sec].en)) pairs.set(en, src[sec].tr[k]);
for (const c of Object.values(src.copy)) for (const [k, en] of Object.entries(c.en)) pairs.set(en, c.tr[k]);
for (const [en, tr] of Object.entries(src.names)) pairs.set(en, tr);
const seed = (code) => {
  // reuse the existing shared-dictionary translation when the English text is identical (consistency)
  const out = {};
  const shared = JSON.parse(readFileSync(join(dir, "shared-dicts.json"), "utf8"));
  for (const [k, en] of Object.entries(src.shared.en))
    if (shared[code]?.[k] && en.length >= 15 && !en.includes("plural")) out[en] = shared[code][k];
  return out;
};

const placeholders = (s) =>
  [...s.matchAll(/\{[^{}]*?(?=[,}])/g)]
    .map((m) => m[0])
    .sort()
    .join("|");
// ICU argument names, descending into plural/select branches ("{today}" as a branch body is text, not an argument)
function argNames(s, out = []) {
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "{") continue;
    let depth = 0,
      j = i;
    for (; j < s.length; j++) {
      if (s[j] === "{") depth++;
      else if (s[j] === "}" && --depth === 0) break;
    }
    const body = s.slice(i + 1, j),
      comma = body.indexOf(",");
    out.push((comma < 0 ? body : body.slice(0, comma)).trim());
    if (comma >= 0)
      for (const m of body.matchAll(/(?:=\d+|\w+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) argNames(m[1], out);
    i = j;
  }
  return out;
}
const argSig = (s) => [...new Set(argNames(s))].sort().join("|");
const hasPlural = (s) => /\{\w+,\s*plural/.test(s);

const TR_KEEP =
  /Lefkoşa|Güzelyurt|İskele|Gazimağusa|Girne|Lefke|Kıbrıs|Kıb-Tek|Taşucu|Günün Özeti|Kolay mod|Türkçe|Türkiye|İlk/g;
function validate(code, en, t) {
  if (typeof t !== "string" || !t.trim()) return "empty";
  if (t.includes(" | ")) return "echo"; // input line format leaked into the answer
  const trOrig = pairs.get(en) ?? "";
  if (!SCRIPT[code] && trOrig && trOrig !== en) {
    // Latin-script targets: the model sometimes answers with the Turkish context line instead of translating the English
    const words = (x) =>
      x
        .toLocaleLowerCase("tr")
        .replace(/\{[^}]*\}/g, " ")
        .match(/\p{L}{4,}/gu) ?? [];
    const tw = new Set(words(trOrig).filter((w) => !words(en).includes(w)));
    const mine = words(t);
    if (tw.size && mine.length && mine.filter((w) => tw.has(w)).length / mine.length >= 0.5)
      return "turkish-leak";
    if (t.trim().toLocaleLowerCase("tr") === trOrig.trim().toLocaleLowerCase("tr")) return "turkish-leak";
  }
  if (code === "de" && /\b(du|dein|deine|deinen|deinem|deiner|dir|dich)\b/i.test(t)) return "informal";
  if (code === "fr" && /\b(tu|toi|tes|ta)\b/i.test(t)) return "informal";
  // the model sometimes echoes the Turkish context column: ı ş ğ İ never occur in de/fr/ru/el/ar/fa text
  if (/[ığşİĞŞ]/.test(t.replace(TR_KEEP, "")) && !/[ığşİĞŞ]/.test(en.replace(TR_KEEP, "")))
    return "turkish-leak";
  if (/<think>|^\s*```/.test(t)) return "junk";
  if (placeholders(en) !== placeholders(t)) return "placeholders";
  if ((en.match(/\n/g) ?? []).length !== (t.match(/\n/g) ?? []).length) return "newlines";
  if ((en.match(/#/g) ?? []).length !== (t.match(/#/g) ?? []).length) return "hash";
  const letters = en.replace(/\{[^}]*\}/g, "").replace(/[^A-Za-z]/g, "");
  if (letters.length >= 4 && SCRIPT[code] && !SCRIPT[code].test(t)) return "script";
  if (/[一-鿿぀-ヿ가-힯]/.test(t)) return "cjk";
  if (SCRIPT[code] && /[A-Za-z]{14,}/.test(t.replace(/https?:\S+/g, ""))) return "latin-run";
  if (letters.length >= 25 && t.toLowerCase() === en.toLowerCase()) return "untranslated";
  const r = t.length / Math.max(1, en.length);
  if (en.length > 12 && (r > 3.2 || r < 0.25)) return "length";
  return null;
}
const polish = (t) => t.replaceAll("'", "’").trim(); // ASCII ' would start an ICU quote before { or #

async function chat(system, user, schema) {
  const res = await fetch(`${OLLAMA}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      stream: false,
      think: false,
      format: schema ?? "json",
      keep_alive: "20m",
      options: { temperature: 0.2, num_ctx: 8192, num_predict: 4096 },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(150_000),
  });
  if (!res.ok) throw new Error(`ollama ${res.status}`);
  return (await res.json()).message.content;
}

const sys = (
  code,
) => `You are a senior UI localisation specialist for a news app about Northern Cyprus (KKTC). Translate from English into ${LANG[code][0]}.
Style: ${LANG[code][1]}. Short, natural, calm UI copy for elderly readers; no explanations, no added words.
Rules: copy every {placeholder}, # and \\n exactly as in the source. Never translate or alter text inside braces. Do not translate: ${KEEP}. Preserve punctuation, ellipses and emoji. Do not use ASCII apostrophes; use ’ . Use the typographic quotes of ${LANG[code][0]}.
Glossary (English=target): ${GLOSS[code]}.
Each user line is: number | English text | Turkish original (context only, never translate from it). Reply with ONE flat JSON object whose keys are the line numbers and whose values are the ${LANG[code][0]} translation as a plain string, for example {"1": "...", "2": "..."}. Include every number.`;

async function translateBatch(code, items, hint) {
  const flat = (s) => (s ?? "").replaceAll("\n", "\\n");
  // retries (hint set) drop the Turkish column entirely: it is the source of the leak
  const input = items
    .map(([en], i) => `${i + 1} | ${flat(en)}${hint ? "" : ` | ${flat(pairs.get(en))}`}`)
    .join("\n");
  const out = JSON.parse(await chat(sys(code) + (hint ? `\nPrevious attempt problem: ${hint}` : ""), input));
  return items.map(([en], i) => [en, out[String(i + 1)]]);
}

async function translatePlural(code, en) {
  // one/other bodies are translated per CLDR category of the target locale, rebuilt as ICU.
  const start = en.search(/\{\w+,\s*plural,/);
  if (start < 0) return null;
  let depth = 0,
    end = start;
  for (; end < en.length; end++) {
    if (en[end] === "{") depth++;
    else if (en[end] === "}" && --depth === 0) break;
  }
  const pre = en.slice(0, start),
    post = en.slice(end + 1);
  const head = en.slice(start + 1, end).match(/^(\w+),\s*plural,\s*(.*)$/s);
  const [, name, body] = head;
  const opts = {};
  for (const mm of body.matchAll(/(=?\w+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) opts[mm[1]] = mm[2];
  const cats = PLURAL_CATS[code];
  const system = `${sys(code).split("Input is")[0]}Translate the quantity phrase for each plural category (${cats.join(", ")}) correctly for ${LANG[code][0]} grammar. "#" stands for the number and must stay exactly once in each form. Reply with ONE JSON object {${cats.map((c) => `"${c}"`).join(", ")}}.`;
  const forms = JSON.parse(
    await chat(
      system,
      JSON.stringify({
        one: opts.one,
        other: opts.other,
        example_numbers: { one: 1, other: 5, few: 3, many: 5, zero: 0, two: 2 },
      }),
    ),
  );
  for (const c of cats)
    if (typeof forms[c] !== "string" || (forms[c].match(/#/g) ?? []).length !== 1) return null;
  const outBody = cats.map((c) => `${c} {${polish(forms[c])}}`).join(" ");
  const prefix = pre ? await trShort(code, pre) : "";
  const suffix = post ? await trShort(code, post) : "";
  return `${prefix}{${name}, plural, ${outBody}}${suffix}`;
}
async function trShort(code, text) {
  const [[, t]] = await translateBatch(code, [[text.trim()]]);
  return (text.startsWith(" ") ? " " : "") + polish(t ?? text) + (text.endsWith(" ") ? " " : "");
}

async function run(code) {
  const file = join(dir, "cache", `${code}.json`);
  const cache = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const seeded = seed(code);
  for (const [en, t] of Object.entries(seeded)) if (!cache[en]) cache[en] = { t, ok: true, seed: true };
  const save = () => writeFileSync(file, JSON.stringify(cache, null, 0));
  if (args.includes("--retry-final"))
    for (const v of Object.values(cache))
      if (!v.ok) {
        delete v.final;
        v.tries = 0;
      }
  for (const [en, v] of Object.entries(cache)) // re-validate earlier results with the current rules
    if (
      v.ok &&
      !v.copy &&
      !v.seed &&
      ((v.cos != null && v.cos < 0.6 && en.length > 14) || hasPlural(en)
        ? argSig(en) !== argSig(v.t) || /[ığşİĞŞ]/.test(v.t.replace(TR_KEEP, ""))
        : validate(code, en, v.t))
    )
      cache[en] = { t: en, ok: false, why: "revalidate", tries: 0 };
  for (const [en, tr] of pairs) if (!cache[en] && en === tr) cache[en] = { t: en, ok: true, copy: true }; // names, formats
  let todo = [...pairs.keys()]
    .filter((en) => !OVERRIDES[en])
    .filter((en) => !cache[en] || (cache[en].ok === false && (cache[en].tries ?? 0) < 3 && !cache[en].final));
  if (LIMIT) todo = todo.slice(0, LIMIT);
  console.log(`[${code}] ${todo.length} to translate (${Object.keys(cache).length} cached)`);
  const plural = todo.filter(hasPlural);
  for (const en of plural) {
    let t = null;
    for (let a = 0; a < 3 && !t; a++) t = await translatePlural(code, en).catch(() => null);
    const pluralOk =
      t &&
      argSig(t) === argSig(en) &&
      !/[ığşİĞŞ]/.test(t.replace(TR_KEEP, "")) &&
      (!SCRIPT[code] || SCRIPT[code].test(t));
    cache[en] = pluralOk ? { t, ok: true } : { t: en, ok: false, why: "plural", tries: 3, final: true };
  }
  save();
  const rest = todo.filter((en) => !hasPlural(en));
  const batches = [];
  for (let cur = [], size = 0, i = 0; i <= rest.length; i++) {
    const en = rest[i];
    if (en === undefined || cur.length >= 20 || size + en.length > 2200) {
      if (cur.length) batches.push(cur);
      cur = [];
      size = 0;
      if (en === undefined) break;
    }
    cur.push([en]);
    size += en.length;
  }
  let n = 0;
  const t0 = Date.now();
  for (const batch of batches) {
    let res;
    for (let a = 0; a < 4 && !res; a++) {
      try {
        res = await translateBatch(code, batch);
      } catch (e) {
        // transport trouble (model swapped out by another job, timeout): wait and retry the whole batch, never fan out into singles
        console.log(`[${code}] batch error ${e.message} (attempt ${a + 1})`);
        await new Promise((r) => setTimeout(r, 20000));
      }
    }
    if (!res) {
      console.log(`[${code}] giving up on a batch; rerun later`);
      continue;
    }
    const retry = [];
    for (const [en, t0v] of res) {
      const t = typeof t0v === "string" ? polish(t0v) : t0v;
      const why = validate(code, en, t);
      if (!why) cache[en] = { t, ok: true };
      else retry.push([en, why]);
    }
    for (const [en, why] of retry) {
      let ok = false,
        last = why;
      for (let a = 1; a <= 2 && !ok; a++) {
        try {
          const [[, t1]] = await translateBatch(
            code,
            [[en]],
            `${last}; keep placeholders exactly, translate fully`,
          );
          const t = typeof t1 === "string" ? polish(t1) : t1;
          last = validate(code, en, t);
          if (!last) {
            cache[en] = { t, ok: true };
            ok = true;
          }
        } catch {
          last = "error";
        }
      }
      if (!ok) cache[en] = { t: en, ok: false, why: last, tries: 3, final: true };
    }
    n += batch.length;
    save();
    console.log(
      `[${code}] ${n}/${rest.length} ${((Date.now() - t0) / 1000) | 0}s fails=${Object.values(cache).filter((c) => !c.ok).length}`,
    );
  }
  save();
}

async function embedAll(code) {
  const file = join(dir, "cache", `${code}.json`);
  const cache = JSON.parse(readFileSync(file, "utf8"));
  const ents = Object.entries(cache).filter(([, v]) => v.ok && v.cos === undefined);
  for (let i = 0; i < ents.length; i += 32) {
    const chunk = ents.slice(i, i + 32);
    const r = await fetch(`${OLLAMA}/api/embed`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "bge-m3", input: chunk.flatMap(([en, v]) => [en, v.t]) }),
    });
    const { embeddings: E } = await r.json();
    const dot = (a, b) => a.reduce((s, x, j) => s + x * b[j], 0) / (Math.hypot(...a) * Math.hypot(...b));
    chunk.forEach(([, v], j) => {
      v.cos = Math.round(dot(E[2 * j], E[2 * j + 1]) * 1000) / 1000;
    });
  }
  writeFileSync(file, JSON.stringify(cache));
  const low = ents.filter(([, v]) => v.cos < 0.6).length;
  console.log(`[${code}] embedded ${ents.length}, cos<0.6: ${low}`);
}

for (const code of LOCALES) {
  if (!args.includes("--embed-only")) await run(code);
  if (args.includes("--embed") || args.includes("--embed-only")) await embedAll(code);
}
