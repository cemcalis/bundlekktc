import { type StoryShare, storyPath } from "@ada/shared";
import type { Lang } from "./captions";
import { buildCaption } from "./captions";
import { loadStory } from "./data";
import { type LinkChannel, shortLinkFor } from "./links";
import { autopostCheck } from "./policy";
import type { SocialDeps } from "./types";

/** Payload of GET /v1/stories/:ref/share: cards for every format, tracked links per channel, ready captions. */
export function buildStoryShare(deps: SocialDeps, ref: string, lang: Lang = "tr"): StoryShare | null {
  const s = loadStory(deps, ref, "social");
  if (!s) return null;
  const api = deps.config.ADA_API_URL.replace(/\/+$/, "");
  const path = storyPath(s.slug, s.shortId);
  const mk = (c: LinkChannel) => {
    const l = shortLinkFor(deps, { kind: "story", id: s.shortId, path, campaign: "story" }, c);
    return { code: l.code, url: l.url, target: l.target };
  };
  const links = {
    direct: mk("direct"),
    whatsapp: mk("whatsapp"),
    instagram: mk("instagram"),
    facebook: mk("facebook"),
  };
  const base = {
    lang,
    seed: s.shortId,
    headline: s.data.headline,
    summary: s.data.summary,
    source: s.data.source,
    sourcesCount: s.data.sourceCount,
    time: s.data.time,
    ai: !!s.data.ai,
    category: s.category,
    districts: s.districts,
    sensitiveClass: s.row.sensitive_class,
  };
  const kind = s.breaking ? "breaking" : "standard";
  const wa = buildCaption({ ...base, platform: "whatsapp_message", kind, link: links.whatsapp.url });
  const ig = buildCaption({ ...base, platform: "instagram_post", kind });
  const fb = buildCaption({ ...base, platform: "facebook_post", kind, link: links.facebook.url });
  const card = (f: string) => `${api}/og/story/${s.shortId}.png?f=${f}&v=dark`;
  const verdict = autopostCheck(deps, s);
  return {
    shortId: s.shortId,
    headline: s.data.headline,
    cards: { story: card("story"), portrait: card("portrait"), square: card("square"), og: card("og") },
    cardsUsePublisherImage: !!s.photoImageId,
    links,
    whatsappText: wa.text,
    facebookShareUrl: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(links.facebook.url)}`,
    whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(wa.text)}`,
    instagram: {
      caption: ig.text,
      hashtags: ig.hashtags,
      linkStickerUrl: links.instagram.url,
      note: "Instagram akış gönderilerinde bağlantı tıklanamaz: Story'de bağlantı çıkartması ekleyin, gönderide 'biyografideki bağlantı' ifadesini kullanın.",
    },
    facebook: { message: fb.text, link: links.facebook.url },
    aiLabel: s.data.ai ? "AI özeti" : null,
    autopost: verdict,
  };
}
