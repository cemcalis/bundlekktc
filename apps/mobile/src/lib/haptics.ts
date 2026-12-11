import { haptics as hapticMap } from "@ada/tokens";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export type HapticKind = keyof typeof hapticMap;

let enabled = true;
/** In-app Settings toggle (the OS setting is honoured by the system on top of this). */
export const setHapticsEnabled = (v: boolean) => {
  enabled = v;
};

/** Fire the haptic mapped in DESIGN section 6 (`@ada/tokens` haptics). No-op on web. */
export function haptic(kind: HapticKind): void {
  if (!enabled || Platform.OS === "web") return;
  const name = hapticMap[kind];
  try {
    switch (name) {
      case "selection":
        void Haptics.selectionAsync();
        break;
      case "impactLight":
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        break;
      case "impactMedium":
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        break;
      case "notificationSuccess":
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        break;
      case "notificationWarning":
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        break;
      case "notificationError":
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        break;
    }
  } catch {
    /* device without a haptic engine */
  }
}
