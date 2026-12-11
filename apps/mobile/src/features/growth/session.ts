import { type Account, type AccountsClient, createAccountsClient } from "@ada/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { api, ensureDevice } from "@/data";
import { getApiLocale } from "@/data/api";
import { snapshots } from "@/data/snapshots";
import { tokenStore } from "@/data/token-store";
import { detailToCard } from "@/features/common/bookmark";
import { API_URL } from "@/lib/env";

/**
 * Account session on the phone (docs/GROWTH.md). The session token is opaque and lives in the Keychain/Keystore
 * (SecureStore), never in AsyncStorage and never in analytics. Everything works without an account: this module only
 * matters after someone chose to sign in.
 */
const NAME = "ada_session_token";
const WEB_KEY = "ada.session.token.web"; // Expo-web QA only

type State = { loaded: boolean; signedIn: boolean; account: Account | null };
let state: State = { loaded: false, signedIn: false, account: null };
const listeners = new Set<() => void>();
const set = (s: State) => {
  state = s;
  for (const l of listeners) l();
};
export const subscribeSession = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getSession = () => state;

let sessionTok: string | null = null;
let deviceTok: string | null = null;

async function readToken(): Promise<string | null> {
  try {
    return Platform.OS === "web" ? await AsyncStorage.getItem(WEB_KEY) : await SecureStore.getItemAsync(NAME);
  } catch {
    return null;
  }
}
async function writeToken(token: string | null): Promise<void> {
  try {
    if (Platform.OS === "web") {
      if (token) await AsyncStorage.setItem(WEB_KEY, token);
      else await AsyncStorage.removeItem(WEB_KEY);
    } else if (token) {
      await SecureStore.setItemAsync(NAME, token, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
      });
    } else await SecureStore.deleteItemAsync(NAME);
  } catch {
    /* storage unavailable: the session lasts until the app closes */
  }
}

const client: AccountsClient = createAccountsClient({
  baseUrl: API_URL,
  getDeviceToken: () => deviceTok,
  getSessionToken: () => sessionTok,
  getLocale: () => getApiLocale(),
});

/** The client with fresh tokens (the device token lives in SecureStore and is read async). */
export async function accounts(opts: { device?: boolean } = {}): Promise<AccountsClient> {
  if (opts.device) await ensureDevice();
  deviceTok = await tokenStore.get();
  return client;
}

let loading: Promise<void> | null = null;
/** Restore the session at app start; a dead token (revoked / deleted account) is dropped silently. */
export function loadSession(): Promise<void> {
  loading ??= (async () => {
    sessionTok = await readToken();
    if (!sessionTok) return set({ loaded: true, signedIn: false, account: null });
    try {
      const account = await client.me();
      set({ loaded: true, signedIn: true, account });
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403 || status === 404) {
        sessionTok = null;
        await writeToken(null);
        set({ loaded: true, signedIn: false, account: null });
      } else {
        // offline: stay signed in with what we know
        set({ loaded: true, signedIn: true, account: null });
      }
    }
  })();
  return loading;
}

export async function acceptSignIn(token: string, account: Account): Promise<void> {
  sessionTok = token;
  await writeToken(token);
  set({ loaded: true, signedIn: true, account });
}

export async function clearSession(): Promise<void> {
  sessionTok = null;
  await writeToken(null);
  set({ loaded: true, signedIn: false, account: null });
}

/**
 * Saves are local-first on the phone, so after sign-in the stories saved on other devices are copied in (at most 30,
 * one request each; failures are skipped and picked up next time).
 */
export async function pullRemoteSaved(): Promise<number> {
  let added = 0;
  try {
    const have = new Set((await snapshots.listSaved()).map((s) => s.shortId));
    const page = await api.devices.bookmarks({ limit: 50 });
    const missing = page.items.filter((b) => b.subject === "story" && !have.has(b.shortId)).slice(0, 30);
    for (const b of missing) {
      try {
        const ref = b.path.split("/").pop() ?? b.shortId;
        const detail = await api.story(ref);
        await snapshots.putSaved({
          subject: "story",
          shortId: b.shortId,
          card: detailToCard(detail),
          savedAt: b.savedAt,
        });
        added++;
      } catch {
        /* skip this one */
      }
    }
  } catch {
    /* offline */
  }
  return added;
}
