import { useQueryClient } from "@tanstack/react-query";
import { FlatList, StyleSheet, View } from "react-native";
import { AppText, Button, EmptyState, PressableScale, ScreenTopBar, useGutter, useToast } from "@/components";
import { useHistory } from "@/data";
import { useNav } from "@/features/common/nav";
import { useT } from "@/features/strings";
import { qk } from "@/lib/cache-keys";
import { KEYS, writeJson } from "@/lib/storage";
import { useTheme } from "@/theme";

/** Okuma geçmişi: local only (the server copy exists only when the reader created a device). */
export default function HistoryScreen() {
  const t = useT();
  const { colors } = useTheme();
  const gutter = useGutter();
  const nav = useNav();
  const qc = useQueryClient();
  const toast = useToast();
  const history = useHistory().data ?? [];
  const clear = async () => {
    await writeJson(KEYS.history, []);
    qc.setQueryData(qk.local.history(), []);
    toast.show({ message: t("library.historyCleared") });
  };
  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar
        title={t("library.historyTitle")}
        onBack={nav.back}
        trailing={
          history.length > 0 ? (
            <Button variant="ghost" label={t("f.clear")} onPress={() => void clear()} />
          ) : null
        }
      />
      <FlatList
        data={history}
        keyExtractor={(h) => h.shortId}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 48, flexGrow: 1 }}
        ListEmptyComponent={<EmptyState title={t("library.historyEmpty")} body="" />}
        renderItem={({ item }) => (
          <PressableScale
            accessibilityRole="link"
            accessibilityLabel={item.headline}
            onPress={() =>
              nav.router.push({
                pathname: item.subject === "story" ? "/story/[ref]" : "/article/[ref]",
                params: { ref: item.shortId },
              })
            }
            style={styles.row}
          >
            <AppText variant="cardCompact" numberOfLines={2}>
              {item.headline}
            </AppText>
            <AppText variant="caption" color="text3">
              {t.relative(item.at)}
            </AppText>
          </PressableScale>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 }, row: { gap: 2, paddingVertical: 10, minHeight: 56 } });
