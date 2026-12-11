import { brand } from "@ada/shared";

export const dynamic = "force-static";

/** `ADA_ADS_TXT` (full file content) when ads are sold; otherwise an explicit empty authorisation file. */
export function GET() {
  const body = process.env.ADA_ADS_TXT?.trim() || `# ${brand.name}: no authorised digital sellers yet\n`;
  return new Response(`${body}\n`, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
