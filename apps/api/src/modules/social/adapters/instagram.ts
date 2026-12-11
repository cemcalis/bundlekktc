import type { SocialDeps } from "../types";
import { type Adapter, errText, graph, type PublishPayload, type PublishResult } from "./types";

/** Instagram API with Facebook Login: container -> (poll status) -> media_publish. JPEG only, public URLs. */
export const IG_POSTS_PER_24H = 50; // docs say 100 (publish endpoint) / 50 (carousel section): enforce the stricter value

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function waitFinished(
  deps: SocialDeps,
  token: string,
  id: string,
  tries = 6,
  delayMs = 1500,
): Promise<string | null> {
  for (let i = 0; i < tries; i++) {
    const r = await graph<{ status_code?: string }>(deps, "GET", `/${id}?fields=status_code`, token);
    const s = r.data.status_code;
    if (!r.ok) return errText(r.data, "status check failed");
    if (s === "FINISHED" || s === undefined) return null; // images are usually ready immediately
    if (s === "ERROR" || s === "EXPIRED") return `container ${s}`;
    if (delayMs) await sleep(delayMs);
  }
  return "container not ready in time";
}

export const instagramAdapter: Adapter = {
  channel: "instagram",
  configured: (deps) => !!(deps.config.META_PAGE_ACCESS_TOKEN && deps.config.META_IG_USER_ID),
  async publish(deps, p: PublishPayload): Promise<PublishResult> {
    const token = deps.config.META_PAGE_ACCESS_TOKEN as string;
    const ig = deps.config.META_IG_USER_ID as string;
    const delay = deps.fetch ? 0 : 1500;
    try {
      const lim = await graph<{ data?: { quota_usage?: number }[] }>(
        deps,
        "GET",
        `/${ig}/content_publishing_limit?fields=quota_usage`,
        token,
      );
      const used = lim.data.data?.[0]?.quota_usage;
      if (lim.ok && typeof used === "number" && used >= IG_POSTS_PER_24H)
        return { ok: false, retryable: true, error: `instagram publishing limit reached (${used}/24h)` };
      if (p.mediaUrls.length === 0) return { ok: false, error: "no media: Instagram needs an image" };
      let creation: string;
      if (p.format === "carousel" && p.mediaUrls.length > 1) {
        const children: string[] = [];
        for (const url of p.mediaUrls.slice(0, 20)) {
          const c = await graph<{ id?: string }>(deps, "POST", `/${ig}/media`, token, {
            image_url: url,
            is_carousel_item: true,
          });
          if (!c.ok || !c.data.id) return { ok: false, error: errText(c.data, "carousel child failed") };
          children.push(c.data.id);
        }
        for (const id of children) {
          const bad = await waitFinished(deps, token, id, 6, delay);
          if (bad) return { ok: false, error: bad };
        }
        const parent = await graph<{ id?: string }>(deps, "POST", `/${ig}/media`, token, {
          media_type: "CAROUSEL",
          children: children.join(","),
          caption: p.caption,
        });
        if (!parent.ok || !parent.data.id)
          return { ok: false, error: errText(parent.data, "carousel container failed") };
        creation = parent.data.id;
      } else {
        const isStory = p.format === "story";
        const c = await graph<{ id?: string }>(deps, "POST", `/${ig}/media`, token, {
          image_url: p.mediaUrls[0],
          ...(isStory ? { media_type: "STORIES" } : { caption: p.caption }),
        });
        if (!c.ok || !c.data.id) return { ok: false, error: errText(c.data, "container failed") };
        creation = c.data.id;
      }
      const bad = await waitFinished(deps, token, creation, 6, delay);
      if (bad) return { ok: false, error: bad };
      const pub = await graph<{ id?: string }>(deps, "POST", `/${ig}/media_publish`, token, {
        creation_id: creation,
      });
      if (!pub.ok || !pub.data.id)
        return { ok: false, error: errText(pub.data, "media_publish failed"), retryable: pub.status >= 500 };
      return { ok: true, externalId: pub.data.id };
    } catch (e) {
      return { ok: false, retryable: true, error: `network: ${(e as Error).message}` };
    }
  },
};
