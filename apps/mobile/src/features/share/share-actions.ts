import * as Clipboard from "expo-clipboard";
import { Directory, File, Paths } from "expo-file-system";
import * as Linking from "expo-linking";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

/** Downloads a generated card into the cache and returns a file:// URI (native only). */
export async function downloadCard(url: string): Promise<string | null> {
  if (Platform.OS === "web") return null;
  try {
    const dir = new Directory(Paths.cache, "share");
    if (!dir.exists) dir.create();
    const file = await File.downloadFileAsync(url, dir, { idempotent: true });
    return file.uri;
  } catch {
    return null;
  }
}

export async function shareImage(url: string, title: string): Promise<"shared" | "unavailable" | "failed"> {
  if (!(await Sharing.isAvailableAsync())) return "unavailable";
  const uri = await downloadCard(url);
  if (!uri) return "failed";
  try {
    await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: title, UTI: "public.png" });
    return "shared";
  } catch {
    return "failed";
  }
}

export async function copyText(text: string): Promise<void> {
  await Clipboard.setStringAsync(text);
}

export async function openExternal(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
