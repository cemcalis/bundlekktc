import { type Adapter, errText, graph, type PublishPayload, type PublishResult } from "./types";

/** Facebook Pages: link post (/feed) or photo (/photos). Provider-side scheduling needs 10 min to 30 days ahead. */
export const facebookAdapter: Adapter = {
  channel: "facebook",
  configured: (deps) => !!(deps.config.META_PAGE_ID && deps.config.META_PAGE_ACCESS_TOKEN),
  async publish(deps, p: PublishPayload): Promise<PublishResult> {
    const token = deps.config.META_PAGE_ACCESS_TOKEN as string;
    const page = deps.config.META_PAGE_ID as string;
    try {
      const body: Record<string, unknown> =
        p.format === "link" || p.mediaUrls.length === 0
          ? { message: p.caption, ...(p.linkUrl ? { link: p.linkUrl } : {}), published: true }
          : {
              url: p.mediaUrls[0],
              caption: p.linkUrl ? `${p.caption}\n${p.linkUrl}` : p.caption,
              published: true,
            };
      const path = p.format === "link" || p.mediaUrls.length === 0 ? `/${page}/feed` : `/${page}/photos`;
      const r = await graph<{ id?: string; post_id?: string }>(deps, "POST", path, token, body);
      if (!r.ok || !(r.data.post_id || r.data.id))
        return {
          ok: false,
          error: errText(r.data, "facebook post failed"),
          retryable: r.status >= 500 || r.status === 429,
        };
      return { ok: true, externalId: (r.data.post_id ?? r.data.id) as string };
    } catch (e) {
      return { ok: false, retryable: true, error: `network: ${(e as Error).message}` };
    }
  },
};
