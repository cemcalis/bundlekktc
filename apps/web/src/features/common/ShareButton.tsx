"use client";

import type { StoryShare } from "@ada/shared";
import { Share2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactElement, useState } from "react";
import { SHARE_ICONS, ShareSheet, type ShareTarget, useCopiedToast } from "@/components/story/ShareSheet";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { track } from "@/lib/analytics";

const isShare = (x: unknown): x is StoryShare =>
  typeof x === "object" && x !== null && "cards" in x && "links" in x;

/** Same-origin card URL: the API returns absolute URLs for its own origin, we always go through /api. */
const viaProxy = (u: string) => {
  try {
    const p = new URL(u, "http://x");
    return p.pathname.startsWith("/og/") ? `/api${p.pathname}${p.search}` : u;
  } catch {
    return u;
  }
};

async function download(url: string, name: string): Promise<File | null> {
  const res = await fetch(viaProxy(url));
  if (!res.ok) return null;
  const blob = await res.blob();
  const file = new File([blob], name, { type: blob.type || "image/png" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return file;
}

/**
 * Share trigger + sheet. With a story `shortId` the sheet loads /v1/stories/:ref/share lazily:
 * Instagram story/post cards, tracked WhatsApp/Facebook links, copy. Without it (or if the call
 * fails) it falls back to plain WhatsApp / Facebook / copy links for the page URL.
 */
export function ShareButton({
  url,
  title,
  source,
  shortId,
  className,
  trigger,
}: {
  url: string;
  title: string;
  source: string;
  shortId?: string;
  className?: string;
  /** Custom trigger (the story action bar uses a labelled bar item); default is the small secondary button. */
  trigger?: ReactElement;
}) {
  const t = useTranslations("Ui.share");
  const a = useTranslations("action");
  const copied = useCopiedToast();
  const toast = useToast();
  const [data, setData] = useState<StoryShare | null>(null);
  const enc = encodeURIComponent;

  const onOpen = async (open: boolean) => {
    if (!open || data || !shortId) return;
    try {
      const res = await fetch(`/api/v1/stories/${enc(shortId)}/share`);
      if (res.ok) {
        const j: unknown = await res.json();
        if (isShare(j)) setData(j);
      }
    } catch {
      /* fallback tiles stay */
    }
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      copied();
      track("share", { target: "copy", surface: "story" });
    } catch {
      /* clipboard blocked */
    }
  };

  const targets: ShareTarget[] = data
    ? [
        {
          id: "whatsapp",
          label: t("whatsapp"),
          icon: SHARE_ICONS.whatsapp,
          href: data.whatsappShareUrl,
        },
        {
          id: "instagram",
          label: t("instagram"),
          icon: SHARE_ICONS.instagram,
          onSelect: async () => {
            const file = await download(data.cards.story, `${shortId}-story.png`);
            track("share", { target: "instagram", surface: "story" });
            if (file && navigator.canShare?.({ files: [file] })) {
              try {
                await navigator.share({ files: [file], text: data.instagram.caption });
              } catch {
                /* user cancelled the native sheet */
              }
            } else toast.show(t("saveCard"));
          },
        },
        { id: "facebook", label: t("facebook"), icon: SHARE_ICONS.facebook, href: data.facebookShareUrl },
      ]
    : [
        {
          id: "whatsapp",
          label: t("whatsapp"),
          icon: SHARE_ICONS.whatsapp,
          href: `https://wa.me/?text=${enc(`${title} ${url}`)}`,
        },
        {
          id: "facebook",
          label: t("facebook"),
          icon: SHARE_ICONS.facebook,
          href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
        },
      ];
  const utilities: ShareTarget[] = [
    {
      id: "copy",
      label: t("copy"),
      icon: SHARE_ICONS.copy,
      onSelect: () => copy(data?.links.direct.url ?? url),
    },
    ...(data
      ? [
          {
            id: "save",
            label: t("saveCard"),
            icon: SHARE_ICONS.save,
            onSelect: async () => {
              await download(data.cards.portrait, `${shortId}-post.png`);
              track("share", { target: "other", surface: "story" });
            },
          },
        ]
      : []),
  ];
  return (
    <ShareSheet
      targets={targets}
      utilities={utilities}
      onOpenChange={onOpen}
      onShared={(tg) => {
        if (tg.id === "whatsapp" || tg.id === "facebook") track("share", { target: tg.id, surface: "story" });
      }}
      preview={
        data ? (
          // biome-ignore lint/performance/noImgElement: generated card PNG from the API
          <img src={viaProxy(data.cards.story)} alt={title} className="size-full object-cover" />
        ) : (
          <div className="flex h-full w-full flex-col justify-end gap-2 bg-gradient-to-br from-brand to-brand-hover p-4 text-start text-brand-contrast">
            <p className="font-display text-lg leading-snug font-semibold text-balance">{title}</p>
            <p className="ada-t-caption opacity-80">{source}</p>
          </div>
        )
      }
      trigger={
        trigger ?? (
          <Button
            variant="secondary"
            size="sm"
            icon={<Share2 aria-hidden className="size-4" />}
            className={className}
          >
            {a("share")}
          </Button>
        )
      }
    />
  );
}
