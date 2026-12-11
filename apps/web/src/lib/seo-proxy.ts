import { apiOrigin } from "@/lib/api/server";

/** Pass an API SEO endpoint through at its public path (xml/txt/json keep their content type). */
export async function proxyApi(
  path: string,
  revalidate: number,
  init?: { transform?: (body: string) => string },
) {
  let res: Response;
  try {
    res = await fetch(`${apiOrigin()}${path}`, {
      next: { revalidate },
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    return new Response("upstream unavailable", { status: 503, headers: { "retry-after": "60" } });
  }
  if (!res.ok)
    return new Response(res.status === 404 ? "not found" : "upstream error", { status: res.status });
  const body = await res.text();
  return new Response(init?.transform ? init.transform(body) : body, {
    status: 200,
    headers: {
      "content-type": res.headers.get("content-type") ?? "text/plain; charset=utf-8",
      "cache-control": `public, max-age=0, s-maxage=${revalidate}, stale-while-revalidate=${revalidate * 2}`,
      "x-content-type-options": "nosniff",
    },
  });
}
