import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { ScreenTopBar, useGutter } from "@/components";
import { useNav } from "@/features/common/nav";
import { useTheme } from "@/theme";
import { BriefingContent, refOfItem } from "./BriefingContent";
import { BriefingPlayerBar } from "./BriefingPlayer";
import { useBriefing } from "./data";
import { loadBriefing, stopAndReset } from "./player";
import { useBT } from "./strings";
import type { BriefingItem } from "./types";

/** `/gunun-ozeti` (deep link `ada://gunun-ozeti`, used by the daily push): the sheet's content as a screen. */
export default function BriefingScreen() {
  const t = useBT();
  const nav = useNav();
  const gutter = useGutter();
  const { colors, isSenior } = useTheme();
  const [scope, setScope] = useState<string | null>(null);
  const q = useBriefing(t.locale, { district: scope });
  const b = q.data;
  useEffect(() => {
    if (b) loadBriefing(b);
  }, [b]);
  // Leaving the screen stops the voice cleanly.
  useEffect(() => stopAndReset, []);
  const open = useCallback(
    (i: BriefingItem) => {
      stopAndReset();
      nav.router.push({ pathname: "/story/[ref]", params: { ref: refOfItem(i) } });
    },
    [nav],
  );
  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar title={t("briefing.title")} onBack={nav.back} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 24 }}>
        <BriefingContent
          briefing={b}
          loading={q.isLoading}
          error={q.isError}
          onRetry={() => void q.refetch()}
          onOpen={open}
          scope={scope}
          onScope={(d) => {
            stopAndReset();
            setScope(d);
          }}
          senior={isSenior}
        />
      </ScrollView>
      {b ? (
        <View
          style={[
            styles.bar,
            { paddingHorizontal: gutter, backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
        >
          <BriefingPlayerBar briefing={b} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { paddingTop: 8, paddingBottom: 24, borderTopWidth: StyleSheet.hairlineWidth },
});
