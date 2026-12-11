import { useCallback, useEffect, useState } from "react";
import { readJson, writeJson } from "@/lib/storage";
import { DEFAULT_READER_PREFS, READER_PREFS_KEY, type ReaderPrefs, sanitizeReaderPrefs } from "./prefs-core";

export * from "./prefs-core";

export function useReaderPrefs() {
  const [prefs, setPrefs] = useState<ReaderPrefs>(DEFAULT_READER_PREFS);
  useEffect(() => {
    void readJson<unknown>(READER_PREFS_KEY, null).then((v) => setPrefs(sanitizeReaderPrefs(v)));
  }, []);
  const update = useCallback((patch: Partial<ReaderPrefs>) => {
    setPrefs((p) => {
      const next = sanitizeReaderPrefs({ ...p, ...patch });
      void writeJson(READER_PREFS_KEY, next);
      return next;
    });
  }, []);
  return { prefs, update };
}
