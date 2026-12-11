import { nativeFonts } from "@ada/tokens";
import { Fraunces_600SemiBold } from "@expo-google-fonts/fraunces/600SemiBold";
import { Fraunces_700Bold } from "@expo-google-fonts/fraunces/700Bold";
import { Manrope_400Regular } from "@expo-google-fonts/manrope/400Regular";
import { Manrope_600SemiBold } from "@expo-google-fonts/manrope/600SemiBold";
import { Manrope_700Bold } from "@expo-google-fonts/manrope/700Bold";
import { useFonts } from "expo-font";

/** Exactly the five static weights DESIGN specifies, registered under the `nativeFonts` keys. */
export const fontAssets = {
  [nativeFonts.display600]: Fraunces_600SemiBold,
  [nativeFonts.display700]: Fraunces_700Bold,
  [nativeFonts.sans400]: Manrope_400Regular,
  [nativeFonts.sans600]: Manrope_600SemiBold,
  [nativeFonts.sans700]: Manrope_700Bold,
};

/** `true` once fonts are loaded (or failed: we then fall back to system fonts instead of blocking the app). */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts(fontAssets);
  return loaded || !!error;
}
