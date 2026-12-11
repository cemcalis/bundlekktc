import { brand, type StoryShare, StoryShareSchema } from "@ada/shared";
import { useQuery } from "@tanstack/react-query";
import { getApiLocale } from "@/data/api";
import { API_URL, SITE_URL } from "@/lib/env";

export interface ShareInput {
  shortId: string;
  headline: string;
  /** Story or article path on the site (starts with "/"). */
  path: string;
  subject: "story" | "article";
}

/** Everything the share sheet needs; built locally when the API's share endpoint is unavailable. */
export interface ShareModel {
  cards: { story: string; portrait: string; square: string; og: string };
  whatsappText: string;
  whatsappUrl: string;
  facebookUrl: string;
  link: string;
  aiLabel: string | null;
  fromApi: boolean;
}

export function localShare(input: ShareInput): ShareModel {
  const link = `${SITE_URL}${input.path}`;
  const og = `${API_URL}/og/${input.subject}/${input.shortId}.png`;
  const whatsappText = `*${input.headline}*\n${link}\n\n${brand.name}`;
  return {
    cards: { story: og, portrait: og, square: og, og },
    whatsappText,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(whatsappText)}`,
    facebookUrl: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(link)}`,
    link,
    aiLabel: null,
    fromApi: false,
  };
}

function fromApi(s: StoryShare): ShareModel {
  return {
    cards: s.cards,
    whatsappText: s.whatsappText,
    whatsappUrl: s.whatsappShareUrl,
    facebookUrl: s.facebookShareUrl,
    link: s.links.direct.url,
    aiLabel: s.aiLabel,
    fromApi: true,
  };
}

/** `GET /v1/stories/:ref/share` (tracked short links + generated cards); falls back to local text and /og. */
export function useShareModel(input: ShareInput | null, enabled: boolean) {
  return useQuery({
    queryKey: ["share", input?.shortId],
    enabled: enabled && !!input,
    staleTime: 10 * 60_000,
    meta: { persist: false },
    queryFn: async ({ signal }): Promise<ShareModel> => {
      if (!input) throw new Error("no input");
      if (input.subject === "story") {
        try {
          const res = await fetch(`${API_URL}/v1/stories/${input.shortId}/share`, {
            signal,
            headers: { Accept: "application/json", "Accept-Language": getApiLocale() },
          });
          if (res.ok) return fromApi(StoryShareSchema.parse(await res.json()));
        } catch {
          /* fall through to the local model */
        }
      }
      return localShare(input);
    },
  });
}
