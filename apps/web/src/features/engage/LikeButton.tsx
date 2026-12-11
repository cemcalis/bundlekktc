"use client";

import type { LikeState } from "@ada/shared";
import { Heart } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { getBrowserApi } from "@/lib/api/client";

/**
 * Anonymous like counter (privacy-safe: the API stores only a salted hash of the voter). Optimistic toggle;
 * the count loads after hydration so the server HTML stays cacheable.
 */
export function LikeButton({ subject, shortId }: { subject: "story" | "article"; shortId: string }) {
  const t = useTranslations("Engage");
  const toast = useToast();
  const [s, setS] = useState<LikeState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    getBrowserApi()
      .likes.get(subject, shortId)
      .then((v) => live && setS(v))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [subject, shortId]);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    const prev = s ?? { count: 0, liked: false };
    setS({ count: Math.max(0, prev.count + (prev.liked ? -1 : 1)), liked: !prev.liked });
    try {
      const api = getBrowserApi().likes;
      setS(await (prev.liked ? api.unlike(subject, shortId) : api.like(subject, shortId)));
    } catch {
      setS(prev);
      toast.show(t("likeError"));
    } finally {
      setBusy(false);
    }
  };

  const liked = !!s?.liked;
  return (
    <Button
      variant="secondary"
      size="sm"
      aria-pressed={liked}
      aria-label={s ? `${liked ? t("liked") : t("like")}, ${t("likeCount", { count: s.count })}` : t("like")}
      disabled={busy}
      icon={<Heart aria-hidden className={liked ? "size-4 fill-current text-breaking" : "size-4"} />}
      onClick={() => void toggle()}
    >
      <span className="tabular-nums">{s ? s.count : 0}</span>
    </Button>
  );
}
