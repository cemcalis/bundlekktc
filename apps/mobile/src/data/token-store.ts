import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { KEYS, removeKey } from "@/lib/storage";

const NAME = "ada_device_token";

/** Device bearer token: Keychain/Keystore on native; AsyncStorage on Expo-web (QA only). */
export const tokenStore = {
  async get(): Promise<string | null> {
    try {
      if (Platform.OS === "web") return await AsyncStorage.getItem(KEYS.deviceTokenWeb);
      return await SecureStore.getItemAsync(NAME);
    } catch {
      return null;
    }
  },
  async set(token: string): Promise<void> {
    if (Platform.OS === "web") await AsyncStorage.setItem(KEYS.deviceTokenWeb, token);
    else
      await SecureStore.setItemAsync(NAME, token, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
  },
  async clear(): Promise<void> {
    try {
      if (Platform.OS === "web") await removeKey(KEYS.deviceTokenWeb);
      else await SecureStore.deleteItemAsync(NAME);
    } catch {
      /* already gone */
    }
  },
};
