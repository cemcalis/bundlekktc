import type { LikeState, Translation } from "@ada/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Button, PressableScale } from "@/components";
import { AiLabel } from "@/components/AiLabel";
import { api, useIsFollowing, useToggleFollow } from "@/data";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

/** Anonymous like counter (API stores only a salted hash). Optimistic toggle on top of a cached read. */
export function LikeRow({ subject, shortId }: { subject: "story" | "article"; shortId: string }) {
  const t = useT();
  const qc = useQueryClient();
  const key = ["likes", subject, shortId];
  const q = useQuery({ queryKey: key, queryFn: () => api.likes.get(subject, shortId), staleTime: 30_000 });
  const [busy, setBusy] = useState(false);
  const s: LikeState = q.data ?? { count: 0, liked: false };
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    qc.setQueryData<LikeState>(key, { count: Math.max(0, s.count + (s.liked ? -1 : 1)), liked: !s.liked });
    try {
      qc.setQueryData(
        key,
        await (s.liked ? api.likes.unlike(subject, shortId) : api.likes.like(subject, shortId)),
      );
    } catch {
      qc.setQueryData(key, s);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      variant="secondary"
      icon="Heart"
      label={`${s.liked ? t("engage.liked") : t("engage.like")} · ${s.count}`}
      accessibilityLabel={`${s.liked ? t("engage.liked") : t("engage.like")}, ${t("engage.likeCount", { count: s.count })}`}
      onPress={() => void toggle()}
    />
  );
}

/** Byline with a follow toggle (only when the API says the byline is a person: authorKey set). */
export function AuthorRow({ name, authorKey }: { name: string; authorKey: string | null }) {
  const t = useT();
  const on = useIsFollowing("author", authorKey ?? "");
  const toggle = useToggleFollow();
  if (!authorKey)
    return (
      <AppText variant="caption" color="text3">
        {t("engage.byAuthor", { name })}
      </AppText>
    );
  return (
    <View style={styles.row}>
      <AppText variant="caption" color="text2">
        {t("engage.byAuthor", { name })}
      </AppText>
      <Button
        variant={on ? "secondary" : "ghost"}
        icon={on ? "Check" : "UserPlus"}
        label={on ? t("engage.followingAuthor") : t("engage.followAuthor")}
        onPress={() => toggle.mutate({ kind: "author", ref: authorKey, follow: !on })}
      />
    </View>
  );
}

/** "AI ile çevrildi" + "Orijinalini gör" for a foreign-language article; renders nothing unless a translation exists. */
export function TranslationCard({
  articleRef,
  lang,
  original,
}: {
  articleRef: string;
  lang: string;
  original: { headline: string; excerpt: string };
}) {
  const t = useT();
  const { colors, radii } = useTheme();
  const target: "tr" | "en" = t.locale === "tr" ? "tr" : "en";
  const [showOriginal, setShowOriginal] = useState(false);
  const q = useQuery<Translation>({
    queryKey: ["translation", articleRef, target],
    queryFn: () => api.translation(articleRef, target),
    enabled: lang !== target,
    staleTime: 600_000,
    retry: false,
  });
  const tr = q.data;
  if (tr?.state !== "ok" || !tr.headline) return null;
  const head = showOriginal ? original.headline : tr.headline;
  const body = showOriginal ? original.excerpt : (tr.excerpt ?? "");
  return (
    <View
      style={[
        styles.card,
        { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radii.lg },
      ]}
    >
      <View style={styles.row}>
        {showOriginal ? (
          <AppText variant="caption" color="text2">
            {lang.toUpperCase()}
          </AppText>
        ) : (
          <AiLabel label={tr.label} />
        )}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={showOriginal ? t("engage.seeTranslation") : tr.originalLabel}
          onPress={() => setShowOriginal((v) => !v)}
        >
          <AppText variant="label" color="brand">
            {showOriginal ? t("engage.seeTranslation") : tr.originalLabel}
          </AppText>
        </PressableScale>
      </View>
      <AppText variant="cardCompact">{head}</AppText>
      {body ? (
        <AppText variant="body" color="text2">
          {body}
        </AppText>
      ) : null}
      {!showOriginal ? (
        <AppText variant="caption" color="text3">
          {t("engage.translateNote")}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
  },
  card: { borderWidth: 1, padding: 14, gap: 8 },
});
