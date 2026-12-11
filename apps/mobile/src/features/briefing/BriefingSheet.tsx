import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, PressableScale, Sheet } from "@/components";
import { useNav } from "@/features/common/nav";
import { useTheme } from "@/theme";
import { BriefingContent, refOfItem } from "./BriefingContent";
import { BriefingPlayerBar } from "./BriefingPlayer";
import { useBriefing } from "./data";
import { loadBriefing, stopAndReset } from "./player";
import { useBT } from "./strings";
import type { BriefingItem } from "./types";

/** Günün Özeti as a glass bottom sheet: ranked stories in the body, the audio player pinned below. */
export function BriefingSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useBT();
  const nav = useNav();
  const { isSenior } = useTheme();
  const [scope, setScope] = useState<string | null>(null);
  const q = useBriefing(t.locale, { district: scope }, visible);
  const b = q.data;

  useEffect(() => {
    if (b) loadBriefing(b);
  }, [b]);

  const close = useCallback(() => {
    stopAndReset();
    onClose();
  }, [onClose]);
  const open = useCallback(
    (i: BriefingItem) => {
      stopAndReset();
      onClose();
      nav.router.push({ pathname: "/story/[ref]", params: { ref: refOfItem(i) } });
    },
    [nav, onClose],
  );
  const more = useCallback(() => {
    stopAndReset();
    onClose();
    nav.router.push("/digest");
  }, [nav, onClose]);

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title={t("briefing.title")}
      maxHeightRatio={0.92}
      footer={
        b ? (
          <View style={styles.footer}>
            <BriefingPlayerBar briefing={b} />
            {isSenior ? null : (
              <PressableScale
                accessibilityRole="link"
                accessibilityLabel={t("briefing.more")}
                onPress={more}
                style={styles.more}
              >
                <AppText variant="labelSm" color="accentText">
                  {t("briefing.more")}
                </AppText>
              </PressableScale>
            )}
          </View>
        ) : null
      }
    >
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
    </Sheet>
  );
}

const styles = StyleSheet.create({
  footer: { gap: 4 },
  more: { alignSelf: "center", minHeight: 36, justifyContent: "center", paddingHorizontal: 12 },
});
