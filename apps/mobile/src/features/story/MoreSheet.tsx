import type { SourceRef, Topic } from "@ada/shared";
import { StyleSheet, View } from "react-native";
import { AppText, Icon, type IconName, PressableScale, Sheet, useToast } from "@/components";
import { useFollows, useMutes, useToggleFollow, useToggleMute } from "@/data";
import { useT } from "@/features/strings";

interface Row {
  key: string;
  icon: IconName;
  label: string;
  onPress: () => void;
}

/** Overflow actions: mute / unmute source and topics, follow a topic, report. */
export function MoreSheet({
  visible,
  onClose,
  source,
  topics,
  onReport,
  onReader,
  readerLabel,
}: {
  visible: boolean;
  onClose: () => void;
  source?: Pick<SourceRef, "id" | "name"> | null;
  topics: readonly Pick<Topic, "slug" | "name">[];
  onReport: () => void;
  /** Opens the reader mode of this story (it used to sit in the bottom bar). */
  onReader?: () => void;
  readerLabel?: string;
}) {
  const t = useT();
  const toast = useToast();
  const mutes = useMutes().data ?? [];
  const follows = useFollows().data ?? [];
  const toggleMute = useToggleMute();
  const toggleFollow = useToggleFollow();
  const isMuted = (kind: "source" | "topic", ref: string) =>
    mutes.some((m) => m.kind === kind && m.ref === ref);
  const isFollowing = (ref: string) => follows.some((f) => f.kind === "topic" && f.ref === ref);

  const mute = (kind: "source" | "topic", ref: string, on: boolean) => {
    toggleMute.mutate({ kind, ref, mute: on });
    toast.show({ message: on ? t("story.muted") : t("story.unmuted") });
    onClose();
  };

  const rows: Row[] = [];
  if (onReader && readerLabel) {
    rows.push({
      key: "reader",
      icon: "BookOpen",
      label: readerLabel,
      onPress: () => {
        onClose();
        setTimeout(onReader, 260);
      },
    });
  }
  if (source) {
    const m = isMuted("source", source.id);
    rows.push({
      key: "src",
      icon: "BellOff",
      label: t(m ? "story.unmuteSource" : "story.muteSource", { name: source.name }),
      onPress: () => mute("source", source.id, !m),
    });
  }
  for (const tp of topics.slice(0, 3)) {
    const f = isFollowing(tp.slug);
    rows.push({
      key: `f-${tp.slug}`,
      icon: "Plus",
      label: f ? `${t("action.following")}: ${tp.name}` : t("story.followTopic", { name: tp.name }),
      onPress: () => {
        toggleFollow.mutate({ kind: "topic", ref: tp.slug, follow: !f });
        onClose();
      },
    });
    const m = isMuted("topic", tp.slug);
    rows.push({
      key: `m-${tp.slug}`,
      icon: "BellOff",
      label: t(m ? "story.unmuteTopic" : "story.muteTopic", { name: tp.name }),
      onPress: () => mute("topic", tp.slug, !m),
    });
  }
  rows.push({
    key: "report",
    icon: "Flag",
    label: t("action.report"),
    onPress: () => {
      onClose();
      setTimeout(onReport, 260);
    },
  });

  return (
    <Sheet visible={visible} onClose={onClose} title={t("story.more")}>
      <View style={styles.list}>
        {rows.map((r) => (
          <PressableScale
            key={r.key}
            accessibilityRole="button"
            accessibilityLabel={r.label}
            onPress={r.onPress}
            style={styles.row}
          >
            <Icon name={r.icon} size={20} color="text2" />
            <AppText variant="body" style={styles.label}>
              {r.label}
            </AppText>
          </PressableScale>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52 },
  label: { flex: 1 },
});
