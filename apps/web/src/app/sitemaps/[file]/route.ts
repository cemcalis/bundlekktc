import { GUIDE_PATHS } from "@/features/rehber/paths";
import { LOCALE_CODES } from "@/i18n/locales";
import { siteOrigin } from "@/lib/seo/site";
import { proxyApi } from "@/lib/seo-proxy";

export const revalidate = 60;

const XML = "application/xml; charset=utf-8";

/** Static page sitemap: Rehber hub + pages + per-district pages + public info pages (hreflang tr/en). */
function pagesXml(): string {
  const o = siteOrigin();
  const today = new Date().toISOString().slice(0, 10);
  const url = (p: string, l: string) =>
    `${o}${l === "tr" ? "" : `/${l}`}${p === "/" ? (l === "tr" ? "/" : "") : p}`;
  const alt = (p: string) =>
    ["tr", "en"]
      .filter((l) => LOCALE_CODES.includes(l as never))
      .map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${url(p, l)}"/>`)
      .join("");
  const rows = GUIDE_PATHS.flatMap((p) =>
    ["tr", "en"].map((l) => `<url><loc>${url(p, l)}</loc><lastmod>${today}</lastmod>${alt(p)}</url>`),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${rows.join("\n")}\n</urlset>\n`;
}

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  if (file === "pages.xml")
    return new Response(pagesXml(), {
      headers: { "content-type": XML, "cache-control": "public, s-maxage=3600" },
    });
  if (file === "index.xml") {
    // Inject the web-owned pages sitemap into the API index.
    return proxyApi("/v1/seo/sitemaps/index.xml", 300, {
      transform: (xml) =>
        xml.replace(
          "</sitemapindex>",
          `<sitemap><loc>${siteOrigin()}/sitemaps/pages.xml</loc><lastmod>${new Date().toISOString()}</lastmod></sitemap>\n</sitemapindex>`,
        ),
    });
  }
  if (!/^[a-z0-9-]+\.xml$/.test(file)) return new Response("not found", { status: 404 });
  const past = /-(\d{8})(-\d+)?\.xml$/.exec(file)?.[1];
  const today = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return proxyApi(`/v1/seo/sitemaps/${file}`, past && past < today ? 86_400 : 60);
}
