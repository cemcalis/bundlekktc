import { Image as ExpoImage } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { AppText, Icon, type IconName, PressableScale, Segmented, Sheet, useToast } from "@/components";
import { track } from "@/data";
import { useT } from "@/features/strings";
import { haptic } from "@/lib/haptics";
import { useTheme } from "@/theme";
import { copyText, openExternal, shareImage } from "./share-actions";
import { type ShareInput, useShareModel } from "./share-data";

type Format = "story" | "portrait" | "square";
const RATIO: Record<Format, number> = { story: 9 / 16, portrait: 4 / 5, square: 1 };

/**
 * Share sheet: generated card preview (Story / Post / Square), WhatsApp with the formatted text,
 * Facebook sharer, Instagram through the shared image file, copy link. Tracked short links come from the API.
 */
export function ShareSheet({
  input,
  visible,
  onClose,
}: {
  input: ShareInput | null;
  visible: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const { colors, radii } = useTheme();
  const toast = useToast();
  const [format, setFormat] = useState<Format>("portrait");
  const [busy, setBusy] = useState<string | null>(null);
  const model = useShareModel(input, visible).data;
  const done = () => {
    haptic("success");
    toast.show({ message: t("share.done") });
    onClose();
  };
  const fail = (msg?: string) => toast.show({ message: msg ?? t("share.failed") });
  const log = (channel: string) =>
    input && track("share", { channel, ref: input.shortId, subject: input.subject });

  const card = model?.cards[format];
  const actions: { key: string; icon: IconName; label: string; run: () => Promise<void> }[] = model
    ? [
        {
          key: "whatsapp",
          icon: "MessageCircle",
          label: t("share.whatsapp"),
          run: async () => {
            log("whatsapp");
            (await openExternal(model.whatsappUrl)) ? done() : fail();
          },
        },
        {
          key: "facebook",
          icon: "Globe",
          label: t("share.facebook"),
          run: async () => {
            log("facebook");
            (await openExternal(model.facebookUrl)) ? done() : fail();
          },
        },
        {
          key: "instagram",
          icon: "Camera",
          label: t("share.instagram"),
          run: async () => {
            log("instagram");
            const r = await shareImage(model.cards.story, t("share.title"));
            if (r === "shared") done();
            else fail(r === "unavailable" ? t("share.cardUnavailable") : undefined);
          },
        },
        {
          key: "copy",
          icon: "Link",
          label: t("share.copyLink"),
          run: async () => {
            log("copy");
            await copyText(model.link);
            haptic("success");
            toast.show({ message: t("a.toast.copied") });
            onClose();
          },
        },
      ]
    : [];

  return (
    <Sheet visible={visible} onClose={onClose} title={t("share.title")}>
      <View style={styles.body}>
        <Segmented
          items={[
            { key: "story", label: t("share.format.story") },
            { key: "portrait", label: t("share.format.portrait") },
            { key: "square", label: t("share.format.square") },
          ]}
          value={format}
          onChange={setFormat}
          accessibilityLabel={t("share.title")}
        />
        <View style={[styles.preview, { backgroundColor: colors.bgSunken, borderRadius: radii.lg }]}>
          {card ? (
            <ExpoImage
              source={{ uri: card }}
              contentFit="contain"
              style={{ width: "100%", aspectRatio: RATIO[format], maxHeight: 280 }}
              accessibilityLabel={t("share.cardPreview")}
              transition={160}
            />
          ) : (
            <ActivityIndicator color={colors.brand} />
          )}
        </View>
        {model?.aiLabel ? (
          <AppText variant="caption" color="text3">
            {t("share.aiNote")}
          </AppText>
        ) : null}
        <View style={styles.grid}>
          {actions.map((a) => (
            <PressableScale
              key={a.key}
              accessibilityRole="button"
              accessibilityLabel={a.label}
              accessibilityState={{ busy: busy === a.key }}
              onPress={async () => {
                setBusy(a.key);
                try {
                  await a.run();
                } finally {
                  setBusy(null);
                }
              }}
              style={[
                styles.tile,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
              ]}
            >
              <View style={[styles.tileIcon, { backgroundColor: colors.brandSoft }]}>
                <Icon name={a.icon} size={22} color="brandSoftText" />
              </View>
              <AppText variant="labelSm" numberOfLines={2} style={styles.tileLabel}>
                {a.label}
              </AppText>
            </PressableScale>
          ))}
        </View>
        {model ? (
          <AppText variant="caption" color="text3">
            {t("share.igHint")}
          </AppText>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 14, paddingBottom: 12 },
  preview: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 160,
    padding: 12,
    overflow: "hidden",
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 76,
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderWidth: 1,
  },
  tileIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  tileLabel: { textAlign: "center" },
});
