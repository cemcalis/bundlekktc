import { brand } from "@ada/shared";
import { themeColors } from "@/lib/theme";

export const dynamic = "force-static";

/** Offline fallback page precached by the service worker (self-contained, bilingual, follows the OS theme). */
const COPY: Record<string, { dir?: "rtl"; text: string; retry: string }> = {
  tr: { text: "Çevrimdışısınız. Bağlantı gelince haberler yeniden yüklenir.", retry: "Tekrar dene" },
  en: { text: "You are offline. News will load again when you reconnect.", retry: "Retry" },
  de: { text: "Sie sind offline. Die Nachrichten laden wieder, sobald Sie verbunden sind.", retry: "Erneut versuchen" },
  fr: { text: "Vous êtes hors ligne. Les actualités se rechargeront dès le retour de la connexion.", retry: "Réessayer" },
  ru: { text: "Вы не в сети. Новости загрузятся снова, когда появится соединение.", retry: "Повторить" },
  el: { text: "Είστε εκτός σύνδεσης. Τα νέα θα φορτώσουν ξανά μόλις επανέλθει η σύνδεση.", retry: "Δοκιμάστε ξανά" },
  ar: { dir: "rtl", text: "أنت غير متصل بالإنترنت. ستُحمَّل الأخبار من جديد عند عودة الاتصال.", retry: "إعادة المحاولة" },
  fa: { dir: "rtl", text: "شما آفلاین هستید. با برقراری اتصال، خبرها دوباره بارگذاری می‌شوند.", retry: "تلاش دوباره" },
};
const html5 = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Static page: every language is in the markup, a tiny script shows the browser language (tr + en by default). */
const blocks = Object.entries(COPY)
  .map(
    ([c, v]) =>
      `<section data-l="${c}" data-r="${html5(v.retry)}" lang="${c}"${v.dir ? ` dir="${v.dir}"` : ""}${c === "tr" || c === "en" ? "" : " hidden"}><p>${html5(v.text)}</p></section>`,
  )
  .join("");
const pick = `<script>(function(){var l=(navigator.language||"tr").slice(0,2).toLowerCase(),m=document.querySelector('[data-l="'+l+'"]');if(!m||l==="tr"||l==="en")return;document.querySelector('[data-l="tr"]').hidden=true;m.hidden=false;document.getElementById("r").textContent=m.dataset.r})()</script>`;

export function GET() {
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${brand.name}</title><style>
:root{color-scheme:light dark;--bg:${themeColors.light};--fg:${themeColors.dark}}
@media(prefers-color-scheme:dark){:root{--bg:${themeColors.dark};--fg:${themeColors.light}}}
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px}
h1{font:700 28px/1.2 Georgia,serif;margin:0 0 8px}p{margin:6px 0;opacity:.8}button{margin-top:16px;min-height:44px;padding:0 24px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;font:600 15px system-ui}
</style></head><body><main><img src="/icon-192.png" width="72" height="72" alt=""><h1>${brand.name}</h1>${blocks}<button id="r" onclick="location.reload()">Tekrar dene / Retry</button></main>${pick}</body></html>`;
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
