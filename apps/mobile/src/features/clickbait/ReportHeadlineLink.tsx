import type { Headline } from "@ada/shared";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { AppText, Icon, PressableScale } from "@/components";
import { usePT } from "@/features/catalog/strings";
import { ReportHeadlineSheet } from "./ReportHeadlineSheet";

/** Quiet "Başlık yanıltıcı mı?" link that opens the report sheet. */
export function ReportHeadlineLink({ shortId, headline }: { shortId: string; headline: Headline }) {
  const t = usePT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t("p.mark.report")}
        haptic="tap"
        onPress={() => setOpen(true)}
        style={styles.link}
      >
        <Icon name="Flag" size={14} color="text3" />
        <AppText variant="labelSm" color="text3">
          {t("p.mark.report")}
        </AppText>
      </PressableScale>
      <ReportHeadlineSheet
        shortId={shortId}
        aiHeadline={headline.isAi}
        visible={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start" },
});
