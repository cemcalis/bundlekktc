import { useCallback, useSyncExternalStore } from "react";
import { readJson, writeJson } from "@/lib/storage";
import {
  DEFAULT_READER_PREFS,
  READER_PREFS_KEY,
  type ReaderPrefs,
  sanitizeReaderPrefs,
} from "../reader/prefs-core";

/**
 * One shared copy of the reader typography (same persisted key as the reader screen), so the story pages in the
 * pager and the "Yazı boyutu" sheet in the persistent bar always agree. Module state + subscribe (no provider).
 */
let state: ReaderPrefs = DEFAULT_READER_PREFS;
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  void readJson<unknown>(READER_PREFS_KEY, null).then((v) => {
    state = sanitizeReaderPrefs(v);
    emit();
  });
}

const subscribe = (l: () => void) => {
  ensureLoaded();
  listeners.add(l);
  return () => void listeners.delete(l);
};
const snapshot = () => state;

export function updateStoryTypography(patch: Partial<ReaderPrefs>): void {
  state = sanitizeReaderPrefs({ ...state, ...patch });
  void writeJson(READER_PREFS_KEY, state);
  emit();
}

export function useStoryTypography() {
  const prefs = useSyncExternalStore(subscribe, snapshot, snapshot);
  const update = useCallback((p: Partial<ReaderPrefs>) => updateStoryTypography(p), []);
  return { prefs, update };
}
