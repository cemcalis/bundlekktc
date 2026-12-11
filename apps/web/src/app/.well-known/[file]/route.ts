import { brand } from "@ada/shared";

export const dynamic = "force-dynamic";

/**
 * /.well-known/security.txt always; apple-app-site-association and assetlinks.json only when the app
 * identifiers are configured (ADA_APPLE_APP_ID = "TEAMID.bundle.id", ADA_ANDROID_PACKAGE + ADA_ANDROID_SHA256).
 */
export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  const json = (o: unknown) =>
    new Response(JSON.stringify(o), {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
    });
  if (file === "security.txt") {
    const contact = process.env.ADA_SECURITY_CONTACT || `mailto:guvenlik@${brand.domain}`;
    const exp = new Date(Date.now() + 300 * 86_400_000).toISOString();
    return new Response(`Contact: ${contact}\nExpires: ${exp}\nPreferred-Languages: tr, en\n`, {
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  if (file === "apple-app-site-association" && process.env.ADA_APPLE_APP_ID)
    return json({
      applinks: {
        details: [
          {
            appIDs: [process.env.ADA_APPLE_APP_ID],
            components: [{ "/": "/haber/*" }, { "/": "/rehber/*" }, { "/": "/ozet/*" }],
          },
        ],
      },
    });
  if (file === "assetlinks.json" && process.env.ADA_ANDROID_PACKAGE && process.env.ADA_ANDROID_SHA256)
    return json([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: process.env.ADA_ANDROID_PACKAGE,
          sha256_cert_fingerprints: [process.env.ADA_ANDROID_SHA256],
        },
      },
    ]);
  return new Response("not found", { status: 404 });
}
