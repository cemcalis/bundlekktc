import { proxyApi } from "@/lib/seo-proxy";

export const revalidate = 300;

/** /feed/all.rss | gundem.atom | all.json ... -> API feeds (links point at our own pages). */
export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  if (!/^[a-z0-9-]+\.(rss|xml|atom|json)$/.test(file)) return new Response("not found", { status: 404 });
  return proxyApi(`/v1/seo/feeds/${file}`, 300);
}
