"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, X } from "lucide-react";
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
import { setCsrfToken } from "./client";
import { type AdminLang, LANG_COOKIE } from "./lang";

export type { AdminLang };

interface LangCtx {
  lang: AdminLang;
  setLang: (l: AdminLang) => void;
}
const LangContext = createContext<LangCtx>({ lang: "tr", setLang: () => undefined });
export const useLang = () => useContext(LangContext);
/** Bilingual inline copy: `L("Kaynaklar", "Sources")`. Admin is Turkish/English only. */
export function useL() {
  const { lang } = useLang();
  return useCallback((tr: string, en: string) => (lang === "en" ? en : tr), [lang]);
}

interface ToastItem {
  id: number;
  text: string;
  tone: "ok" | "bad";
}
interface ToastApi {
  ok: (text: string) => void;
  fail: (text: string) => void;
}
const ToastContext = createContext<ToastApi>({ ok: () => undefined, fail: () => undefined });
export const useToasts = () => useContext(ToastContext);

function Toasts({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const push = useCallback((tone: ToastItem["tone"], text: string) => {
    const id = ++seq.current;
    setItems((cur) => [...cur.slice(-3), { id, text, tone }]);
    setTimeout(() => setItems((cur) => cur.filter((i) => i.id !== id)), tone === "bad" ? 7000 : 3500);
  }, []);
  const api = useMemo<ToastApi>(() => ({ ok: (t) => push("ok", t), fail: (t) => push("bad", t) }), [push]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[var(--ada-z-toast)] flex flex-col items-center gap-2 px-4"
      >
        {items.map((i) => (
          <div
            key={i.id}
            role={i.tone === "bad" ? "alert" : "status"}
            className="pointer-events-auto flex max-w-md items-start gap-2 rounded-md border border-border-strong bg-surface-raised px-3.5 py-2.5 text-[0.875rem] text-text-1 shadow-[var(--ada-shadow-e3)]"
          >
            {i.tone === "bad" ? (
              <CircleAlert className="mt-px size-4 shrink-0 text-breaking" aria-hidden />
            ) : (
              <CheckCircle2 className="mt-px size-4 shrink-0 text-success" aria-hidden />
            )}
            <span className="min-w-0 break-words">{i.text}</span>
            <button
              type="button"
              aria-label="Close"
              className="ms-1 shrink-0 text-text-3 hover:text-text-1"
              onClick={() => setItems((cur) => cur.filter((x) => x.id !== i.id))}
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Puts the per-session CSRF token (HMAC of the session id) where the fetch helper can read it. */
export function CsrfBridge({ token }: { token: string }) {
  setCsrfToken(token);
  useEffect(() => {
    setCsrfToken(token);
  }, [token]);
  return null;
}

export function AdminProvider({ lang: initialLang, children }: { lang: AdminLang; children: ReactNode }) {
  const [lang, setLangState] = useState<AdminLang>(initialLang);
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (n, e) => n < 1 && !(e instanceof Error && "status" in e && Number(e.status) < 500),
            refetchOnWindowFocus: false,
          },
        },
      }),
  );
  const setLang = useCallback((l: AdminLang) => {
    setLangState(l);
    // biome-ignore lint/suspicious/noDocumentCookie: plain cookie so the server can read it on the next request
    document.cookie = `${LANG_COOKIE}=${l}; Path=/admin; Max-Age=31536000; SameSite=Strict`;
    document.documentElement.lang = l;
  }, []);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return (
    <LangContext.Provider value={value}>
      <QueryClientProvider client={client}>
        <Toasts>{children}</Toasts>
      </QueryClientProvider>
    </LangContext.Provider>
  );
}

/** Re-renders every `ms` (SLA timers, relative times). */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
