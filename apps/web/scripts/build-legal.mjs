// Renders docs/legal/*.md to HTML at build time -> src/features/legal/generated.json (no runtime fs, standalone-safe).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "../../../docs/legal");
const out = join(here, "../src/features/legal/generated.json");

const MAP = {
  gizlilik: { tr: "gizlilik-politikasi.tr.md", en: "privacy-policy.en.md" },
  "kullanim-kosullari": { tr: "kullanim-kosullari.tr.md", en: "terms-of-use.en.md" },
  kunye: { tr: "kunye.tr.md" },
  "cerez-politikasi": { tr: "cerez-politikasi.tr.md" },
  "kvkk-aydinlatma": { tr: "kvkk-aydinlatma-metni.tr.md" },
  "icerik-kaldirma-ve-telif": { tr: "icerik-kaldirma-ve-telif-politikasi.tr.md" },
  "yayinci-basvuru": { tr: "yayinci-basvuru-metni.tr.md" },
};

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function render(md) {
  const placeholders = new Set();
  // Placeholders stay visible (TASLAK): {{X}} -> <mark>
  md = md.replace(/\n## Başvuru formu alanları \(uygulama notu\)[\s\S]*?(?=\nİletişim:)/, "");
  const withMarks = md.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, k) => {
    placeholders.add(k);
    return `<mark class="ada-placeholder" title="TASLAK: doldurulacak alan">{{${k}}}</mark>`;
  });
  const draft = /TASLAK|DRAFT/.test(md.slice(0, 400));
  let title = "";
  const renderer = new marked.Renderer();
  const html = marked.parse(withMarks, { gfm: true, renderer, async: false });
  const m = md.match(/^#\s+(?!TASLAK|DRAFT)(.+)$/m);
  title = m ? m[1].trim() : "";
  // The leading "TASLAK" h1 is rendered by the page as a badge: drop it from the body.
  const body = html
    .replace(/^\s*<h1>(TASLAK|DRAFT)[^<]*<\/h1>\s*/i, "")
    .replace(/^\s*<blockquote>[\s\S]*?<\/blockquote>\s*/i, "")
    .replace(/^\s*<h1>[\s\S]*?<\/h1>\s*/i, "")
    .replace(/<table>/g, '<div class="ada-table-wrap"><table>')
    .replace(/<\/table>/g, "</table></div>");
  return { title: esc(title).replace(/&amp;/g, "&"), html: body, placeholders: [...placeholders], draft };
}

const result = {};
for (const [slug, files] of Object.entries(MAP)) {
  result[slug] = {};
  for (const [lc, f] of Object.entries(files)) result[slug][lc] = render(readFileSync(join(src, f), "utf8"));
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(result)}\n`);
console.log(`build-legal: ${Object.keys(result).length} documents`);
