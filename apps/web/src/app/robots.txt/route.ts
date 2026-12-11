import { proxyApi } from "@/lib/seo-proxy";

export const revalidate = 3600;

export async function GET() {
  return proxyApi("/v1/seo/robots.txt", 3600);
}
