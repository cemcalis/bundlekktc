"use client";

import { ApiError, type Bookmark, type Follow, type Prefs, type Profile } from "@ada/shared";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { emitGrowth } from "@/features/growth/store";
import { track } from "@/lib/analytics";
import { deviceApi, readDeviceToken, writeDeviceToken } from "@/lib/device";

type Subject = "story" | "article";
const bmKey = (s: string, id: string) => `${s}:${id}`;

interface Ctx {
  /** Client has read storage (avoids hydration flicker). */
  ready: boolean;
  hasDevice: boolean;
  profile: Profile | null;
  bookmarks: Bookmark[];
  isSaved(subject: Subject, shortId: string): boolean;
  isFollowing(kind: Follow["kind"], ref: string): boolean;
  toggleSave(subject: Subject, shortId: string, surface?: string): Promise<boolean>;
  toggleFollow(kind: Follow["kind"], ref: string): Promise<boolean>;
  isMuted(kind: "source" | "topic" | "author", ref: string): boolean;
  toggleMute(kind: "source" | "topic" | "author", ref: string): Promise<boolean>;
  patchPrefs(p: Partial<Prefs>): Promise<void>;
  removeAll(): Promise<void>;
  reload(): Promise<void>;
  /** Creates the device on first use and returns whether it exists afterwards. */
  ensureDevice(): Promise<boolean>;
}

const ProfileContext = createContext<Ctx | null>(null);

/** Lazy device profile (token in localStorage, created on the first follow/save). */
export function ProfileProvider({ children, locale }: { children: ReactNode; locale: string }) {
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const creating = useRef<Promise<boolean> | null>(null);

  const load = useCallback(async () => {
    if (!readDeviceToken()) {
      setProfile(null);
      setBookmarks([]);
      return;
    }
    try {
      const api = deviceApi();
      const [p, b] = await Promise.all([api.devices.me(), api.devices.bookmarks({ limit: 50 })]);
      setProfile(p);
      setBookmarks(b.items);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 404)) {
        writeDeviceToken(null);
        setProfile(null);
        setBookmarks([]);
      }
    }
  }, []);

  useEffect(() => {
    void load().finally(() => setReady(true));
  }, [load]);

  const ensureDevice = useCallback(async () => {
    if (readDeviceToken()) return true;
    creating.current ??= (async () => {
      try {
        const res = await deviceApi().devices.create({
          platform: "web",
          locale: locale as Prefs["locale"],
        });
        writeDeviceToken(res.token);
        await load();
        return true;
      } catch {
        return false;
      } finally {
        creating.current = null;
      }
    })();
    return creating.current;
  }, [load, locale]);

  const savedSet = useMemo(() => new Set(bookmarks.map((b) => bmKey(b.subject, b.shortId))), [bookmarks]);
  const followSet = useMemo(
    () => new Set((profile?.follows ?? []).map((f) => `${f.kind}:${f.ref}`)),
    [profile],
  );

  const toggleSave = useCallback(
    async (subject: Subject, shortId: string, surface = "story") => {
      const saved = savedSet.has(bmKey(subject, shortId));
      if (!(await ensureDevice())) return saved;
      const api = deviceApi();
      try {
        if (saved) {
          await api.devices.removeBookmark({ subject, shortId });
          track("bookmark_remove", { shortId, surface });
        } else {
          await api.devices.addBookmark({ subject, shortId });
          track("bookmark_add", { shortId, surface });
          emitGrowth("save");
        }
        const b = await api.devices.bookmarks({ limit: 50 });
        setBookmarks(b.items);
        return !saved;
      } catch {
        return saved;
      }
    },
    [ensureDevice, savedSet],
  );

  const toggleFollow = useCallback(
    async (kind: Follow["kind"], ref: string) => {
      const on = followSet.has(`${kind}:${ref}`);
      if (!(await ensureDevice())) return on;
      const api = deviceApi();
      try {
        if (on) await api.devices.unfollow({ kind, ref });
        else {
          await api.devices.follow({ kind, ref });
          track("follow", { id: ref });
          emitGrowth("follow");
        }
        setProfile(await api.devices.me());
        return !on;
      } catch {
        return on;
      }
    },
    [ensureDevice, followSet],
  );

  const muteSet = useMemo(() => new Set((profile?.mutes ?? []).map((m) => `${m.kind}:${m.ref}`)), [profile]);
  const toggleMute = useCallback(
    async (kind: "source" | "topic" | "author", ref: string) => {
      const on = muteSet.has(`${kind}:${ref}`);
      if (!(await ensureDevice())) return on;
      const api = deviceApi();
      try {
        if (on) await api.devices.unmute({ kind, ref });
        else await api.devices.mute({ kind, ref });
        setProfile(await api.devices.me());
        return !on;
      } catch {
        return on;
      }
    },
    [ensureDevice, muteSet],
  );

  const patchPrefs = useCallback(
    async (p: Partial<Prefs>) => {
      if (!(await ensureDevice())) return;
      try {
        const prefs = await deviceApi().devices.patchPrefs(p);
        setProfile((cur) => (cur ? { ...cur, prefs } : cur));
      } catch {
        /* keep local state; the control reflects the last server value */
      }
    },
    [ensureDevice],
  );

  const removeAll = useCallback(async () => {
    try {
      if (readDeviceToken()) await deviceApi().devices.remove();
    } finally {
      writeDeviceToken(null);
      setProfile(null);
      setBookmarks([]);
    }
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      ready,
      hasDevice: !!profile,
      profile,
      bookmarks,
      isSaved: (s, id) => savedSet.has(bmKey(s, id)),
      isFollowing: (k, r) => followSet.has(`${k}:${r}`),
      toggleSave,
      toggleFollow,
      isMuted: (k, r) => muteSet.has(`${k}:${r}`),
      toggleMute,
      patchPrefs,
      removeAll,
      reload: load,
      ensureDevice,
    }),
    [
      ready,
      profile,
      bookmarks,
      savedSet,
      followSet,
      muteSet,
      toggleSave,
      toggleFollow,
      toggleMute,
      patchPrefs,
      removeAll,
      load,
      ensureDevice,
    ],
  );
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): Ctx {
  const c = useContext(ProfileContext);
  if (!c) throw new Error("useProfile outside ProfileProvider");
  return c;
}
