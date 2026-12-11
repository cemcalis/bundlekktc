/** Server-side admin API caller: the bearer token lives only here, never in a client bundle. */
export const API_BASE = (process.env.ADA_API_URL ?? "http://127.0.0.1:4000").replace(/\/+$/, "");

/** Path segments that may be proxied: `/v1/admin/<allowed>`. No traversal, no encoded slashes. */
export function isSafeAdminPath(segments: string[]): boolean {
  return (
    segments.length > 0 && segments.every((s) => /^[A-Za-z0-9._~:@-]+$/.test(s) && s !== "." && s !== "..")
  );
}

export async function forwardToAdminApi(
  token: string,
  segments: string[],
  search: string,
  init: { method: string; body?: string | undefined; contentType?: string | null | undefined },
): Promise<Response> {
  const url = `${API_BASE}/v1/admin/${segments.map(encodeURIComponent).join("/")}${search}`;
  const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: "application/json" };
  if (init.body !== undefined) headers["content-type"] = init.contentType || "application/json";
  try {
    return await fetch(url, {
      method: init.method,
      headers,
      ...(init.body !== undefined ? { body: init.body } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    return Response.json(
      { error: { code: "upstream_unavailable", message: "API'ye ulaşılamıyor" } },
      { status: 502 },
    );
  }
}
