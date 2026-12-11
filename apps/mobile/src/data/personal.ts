import type { Follow, Mute, StoryCard } from "@ada/shared";
import { onlineManager, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { emitGrowth } from "@/features/growth/store";
import { qk } from "@/lib/cache-keys";
import { drain, enqueue, type OutboxOp } from "@/lib/outbox";
import { KEYS, readJson, writeJson } from "@/lib/storage";
import { track } from "./analytics";
import { api, isNetworkError, isPermanentError } from "./api";
import { ensureDevice, useDeviceState } from "./device";
import { useIsOnline } from "./network";
import { snapshots } from "./snapshots";
import type { SavedStory } from "./snapshots-types";
import { tokenStore } from "./token-store";

/* ----------------------------------------------------------------- outbox (offline writes) */

async function runOp(op: OutboxOp): Promise<void> {
  switch (op.type) {
    case "follow":
      await api.devices.follow({ kind: op.kind, ref: op.ref });
      return;
    case "unfollow":
      await api.devices.unfollow({ kind: op.kind, ref: op.ref });
      return;
    case "mute":
      await api.devices.mute({ kind: op.kind, ref: op.ref });
      return;
    case "unmute":
      await api.devices.unmute({ kind: op.kind, ref: op.ref });
      return;
    case "bookmark":
      await api.devices.addBookmark({ subject: op.subject, shortId: op.shortId });
      return;
    case "unbookmark":
      await api.devices.removeBookmark({ subject: op.subject, shortId: op.shortId });
      return;
  }
}

async function queueOp(op: OutboxOp): Promise<void> {
  const q = await readJson<OutboxOp[]>(KEYS.outbox, []);
  await writeJson(KEYS.outbox, enqueue(q, op));
}

/** Executes the op; a network failure parks it in the outbox instead of failing. Returns true when queued. */
async function sendOrQueue(op: OutboxOp): Promise<{ queued: boolean }> {
  try {
    await ensureDevice();
    await runOp(op);
    return { queued: false };
  } catch (e) {
    if (isNetworkError(e) || !onlineManager.isOnline()) {
      await queueOp(op);
      return { queued: true };
    }
    throw e;
  }
}

/** Replays queued writes when connectivity returns. Mount once (components/providers). */
export function useOutboxSync(): void {
  const online = useIsOnline();
  const { hasDevice } = useDeviceState();
  const qc = useQueryClient();
  useEffect(() => {
    if (!online || !hasDevice) return;
    let cancelled = false;
    (async () => {
      const q = await readJson<OutboxOp[]>(KEYS.outbox, []);
      if (q.length === 0) return;
      const left = await drain(q, runOp, isPermanentError);
      if (cancelled) return;
      await writeJson(KEYS.outbox, left);
      if (left.length < q.length) void qc.invalidateQueries({ queryKey: qk.device.all() });
    })();
    return () => {
      cancelled = true;
    };
  }, [online, hasDevice, qc]);
}

/* ----------------------------------------------------------------- follows / mutes */

export function useFollows() {
  const { hasDevice } = useDeviceState();
  return useQuery({
    queryKey: qk.device.follows(),
    queryFn: async () => (await api.devices.follows()).items,
    enabled: hasDevice,
    staleTime: 30_000,
  });
}

export const useIsFollowing = (kind: string, ref: string) =>
  !!useFollows().data?.some((f) => f.kind === kind && f.ref === ref);

export function useToggleFollow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { kind: Follow["kind"]; ref: string; follow: boolean }) =>
      sendOrQueue({ type: v.follow ? "follow" : "unfollow", kind: v.kind, ref: v.ref }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: qk.device.follows() });
      const prev = qc.getQueryData<Follow[]>(qk.device.follows());
      qc.setQueryData<Follow[]>(qk.device.follows(), (old = []) =>
        v.follow
          ? [
              ...old.filter((f) => !(f.kind === v.kind && f.ref === v.ref)),
              { kind: v.kind, ref: v.ref, createdAt: new Date().toISOString() },
            ]
          : old.filter((f) => !(f.kind === v.kind && f.ref === v.ref)),
      );
      track("follow", { kind: v.kind, ref: v.ref, on: v.follow });
      if (v.follow) emitGrowth("follow");
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(qk.device.follows(), ctx?.prev),
    onSuccess: (r) => (r.queued ? undefined : qc.invalidateQueries({ queryKey: qk.device.follows() })),
  });
}

export function useMutes() {
  const { hasDevice } = useDeviceState();
  return useQuery({
    queryKey: qk.device.mutes(),
    queryFn: async () => (await api.devices.mutes()).items,
    enabled: hasDevice,
    staleTime: 30_000,
  });
}

export function useToggleMute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { kind: Mute["kind"]; ref: string; mute: boolean }) =>
      sendOrQueue({ type: v.mute ? "mute" : "unmute", kind: v.kind, ref: v.ref }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: qk.device.mutes() });
      const prev = qc.getQueryData<Mute[]>(qk.device.mutes());
      qc.setQueryData<Mute[]>(qk.device.mutes(), (old = []) =>
        v.mute
          ? [
              ...old.filter((m) => !(m.kind === v.kind && m.ref === v.ref)),
              { kind: v.kind, ref: v.ref, createdAt: new Date().toISOString() },
            ]
          : old.filter((m) => !(m.kind === v.kind && m.ref === v.ref)),
      );
      track("mute", { kind: v.kind, ref: v.ref, on: v.mute });
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(qk.device.mutes(), ctx?.prev),
    onSuccess: (r) => (r.queued ? undefined : qc.invalidateQueries({ queryKey: qk.device.mutes() })),
  });
}

/* ----------------------------------------------------------------- bookmarks (local-first) */

/** Saved stories live in SQLite (works offline and before any device exists); the server copy follows. */
export function useSaved() {
  return useQuery({
    queryKey: qk.local.saved(),
    queryFn: () => snapshots.listSaved(),
    staleTime: Number.POSITIVE_INFINITY,
    meta: { persist: false },
  });
}

export const useIsBookmarked = (shortId: string) => !!useSaved().data?.some((s) => s.shortId === shortId);

export function useToggleBookmark() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { card: StoryCard; save: boolean }) => {
      const item: SavedStory = {
        subject: "story",
        shortId: v.card.shortId,
        card: v.card,
        savedAt: new Date().toISOString(),
      };
      if (v.save) await snapshots.putSaved(item);
      else await snapshots.removeSaved(v.card.shortId);
      return sendOrQueue({
        type: v.save ? "bookmark" : "unbookmark",
        subject: "story",
        shortId: v.card.shortId,
      });
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: qk.local.saved() });
      const prev = qc.getQueryData<SavedStory[]>(qk.local.saved());
      qc.setQueryData<SavedStory[]>(qk.local.saved(), (old = []) =>
        v.save
          ? [
              { subject: "story", shortId: v.card.shortId, card: v.card, savedAt: new Date().toISOString() },
              ...old.filter((s) => s.shortId !== v.card.shortId),
            ]
          : old.filter((s) => s.shortId !== v.card.shortId),
      );
      track(v.save ? "bookmark_add" : "bookmark_remove", { shortId: v.card.shortId });
      if (v.save) emitGrowth("save");
      return { prev };
    },
    onError: async (_e, v, ctx) => {
      // Server rejected (not a network problem): undo the optimistic change everywhere.
      qc.setQueryData(qk.local.saved(), ctx?.prev);
      if (v.save) await snapshots.removeSaved(v.card.shortId);
      else
        await snapshots.putSaved({
          subject: "story",
          shortId: v.card.shortId,
          card: v.card,
          savedAt: new Date().toISOString(),
        });
    },
  });
}

/* ----------------------------------------------------------------- history (local, server only if a device exists) */

export interface HistoryItem {
  subject: "story" | "article";
  shortId: string;
  headline: string;
  at: string;
}
const HISTORY_CAP = 50;

export const useHistory = () =>
  useQuery({
    queryKey: qk.local.history(),
    queryFn: () => readJson<HistoryItem[]>(KEYS.history, []),
    staleTime: Number.POSITIVE_INFINITY,
    meta: { persist: false },
  });

export function useRecordHistory() {
  const qc = useQueryClient();
  return async (subject: "story" | "article", shortId: string, headline: string) => {
    const list = await readJson<HistoryItem[]>(KEYS.history, []);
    const next = [
      { subject, shortId, headline, at: new Date().toISOString() },
      ...list.filter((h) => h.shortId !== shortId),
    ].slice(0, HISTORY_CAP);
    await writeJson(KEYS.history, next);
    qc.setQueryData(qk.local.history(), next);
    track(subject === "story" ? "story_open" : "article_open", { shortId });
    // Never create a device just for history (ARCHITECTURE section 9).
    if (await tokenStore.get()) api.devices.addHistory({ subject, shortId }).catch(() => undefined);
  };
}
