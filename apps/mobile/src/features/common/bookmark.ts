import type { StoryCard, StoryDetail } from "@ada/shared";
import { useCallback, useMemo } from "react";
import { useToast } from "@/components";
import { useSaved, useToggleBookmark } from "@/data";
import { useT } from "@/features/strings";

/** Save / unsave with an undo toast; shared by every list that shows StoryCards. */
export function useBookmarks() {
  const t = useT();
  const toast = useToast();
  const saved = useSaved();
  const toggle = useToggleBookmark();
  const ids = useMemo(() => new Set((saved.data ?? []).map((s) => s.shortId)), [saved.data]);
  const onToggle = useCallback(
    (card: StoryCard) => {
      const save = !ids.has(card.shortId);
      toggle.mutate(
        { card, save },
        {
          onSuccess: (r) =>
            toast.show({
              message: r.queued ? t("a.toast.queued") : save ? t("a.toast.saved") : t("a.toast.removed"),
              actionLabel: t("a.toast.undo"),
              onAction: () => toggle.mutate({ card, save: !save }),
            }),
          onError: () => toast.show({ message: t("a.toast.failed") }),
        },
      );
    },
    [ids, toggle, toast, t],
  );
  return { ids, onToggle };
}

/** A Story page payload as the card shape the bookmark store keeps. */
export const detailToCard = (d: StoryDetail): StoryCard => ({
  ...d,
  sources: d.sources.map((s) => s.source),
});
