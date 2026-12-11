// biome-ignore-all lint/a11y/useSemanticElements: ARIA group role for the speed chips (a fieldset would add default styling/legend semantics)
"use client";

import { Link2, MessageCircle, Pause, Play, SkipBack, SkipForward, Square } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { track } from "@/lib/analytics";

const SPEEDS = [0.8, 1, 1.25, 1.5] as const;

function chunks(script: string): string[] {
  return script
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** On-device TTS (speechSynthesis): locale voice, speed, play/pause/stop, sentence progress. */
export function DigestPlayer({
  script,
  lang,
  minutes,
  whatsappText,
  url,
  id,
}: {
  script: string;
  lang: string;
  minutes: number;
  whatsappText: string;
  url: string;
  id: string;
}) {
  const t = useTranslations("Rest.ozet");
  const pt = useTranslations("Parity.digest");
  const toast = useToast();
  const parts = useMemo(() => chunks(script), [script]);
  const [supported, setSupported] = useState(true);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceUri, setVoiceUri] = useState("");
  const [speed, setSpeedState] = useState<number>(1);
  const [state, setState] = useState<"idle" | "playing" | "paused">("idle");
  const [index, setIndex] = useState(0);
  const run = useRef(0);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const idx = useRef(0);

  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem("ada-digest-speed"));
      if ((SPEEDS as readonly number[]).includes(saved)) setSpeedState(saved);
    } catch {
      /* storage blocked */
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
      return;
    }
    const load = () => {
      const all = window.speechSynthesis.getVoices();
      const base = lang.slice(0, 2).toLowerCase();
      const mine = all.filter((v) => v.lang.toLowerCase().startsWith(base));
      setVoices(mine);
      setVoiceUri((cur) => cur || mine.find((v) => v.default)?.voiceURI || mine[0]?.voiceURI || "");
    };
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", load);
      window.speechSynthesis.cancel();
    };
  }, [lang]);

  const speakFrom = useCallback(
    (start: number, rate: number, uri: string) => {
      const synth = window.speechSynthesis;
      synth.cancel();
      const token = ++run.current;
      idx.current = start;
      const next = () => {
        if (token !== run.current) return;
        if (idx.current >= parts.length) {
          setState("idle");
          setIndex(0);
          return;
        }
        const u = new SpeechSynthesisUtterance(parts[idx.current]);
        u.lang = lang;
        u.rate = rate;
        const v = voices.find((x) => x.voiceURI === uri);
        if (v) u.voice = v;
        u.onstart = () => setIndex(idx.current);
        u.onend = () => {
          idx.current += 1;
          next();
        };
        u.onerror = () => {
          if (token === run.current) setState("idle");
        };
        synth.speak(u);
      };
      setState("playing");
      next();
    },
    [parts, lang, voices],
  );

  // keep the spoken sentence visible inside the transcript (instant jump when the user prefers reduced motion)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `index` is the trigger (the spoken sentence changed)
  useEffect(() => {
    if (state !== "playing") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    activeRef.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [state, index]);

  const play = () => {
    if (state === "paused") {
      window.speechSynthesis.resume();
      setState("playing");
      return;
    }
    track("digest_play", { id });
    speakFrom(0, speed, voiceUri);
  };
  const pause = () => {
    window.speechSynthesis.pause();
    setState("paused");
  };
  const stop = () => {
    run.current++;
    window.speechSynthesis.cancel();
    setState("idle");
    setIndex(0);
  };
  const changeSpeed = (s: number) => {
    setSpeedState(s);
    try {
      localStorage.setItem("ada-digest-speed", String(s));
    } catch {
      /* storage blocked */
    }
    if (state !== "idle") speakFrom(index, s, voiceUri);
  };

  /** Queue navigation: jump a sentence back/forward while playing (restarts the utterance chain there). */
  const skip = (d: number) => {
    const to = Math.min(Math.max(index + d, 0), parts.length - 1);
    speakFrom(to, speed, voiceUri);
  };
  const skipRef = useRef(skip);
  skipRef.current = skip;

  // lock-screen / headset controls
  useEffect(() => {
    if (state === "idle" || typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({ title: parts[index] ?? "", artist: t("listen") });
    ms.setActionHandler("nexttrack", () => skipRef.current(1));
    ms.setActionHandler("previoustrack", () => skipRef.current(-1));
    return () => {
      ms.setActionHandler("nexttrack", null);
      ms.setActionHandler("previoustrack", null);
    };
  }, [state, index, parts, t]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.show(t("copy"));
    } catch {
      /* ignore */
    }
  };
  const pct = parts.length ? Math.round(((state === "idle" ? 0 : index + 1) / parts.length) * 100) : 0;

  return (
    <div className="flex flex-col gap-4 ada-glass ada-glass-thick rounded-xl p-4 md:p-5">
      {supported ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            {state === "playing" ? (
              <Button onClick={pause} icon={<Pause aria-hidden className="size-5" />}>
                {t("pause")}
              </Button>
            ) : (
              <Button onClick={play} icon={<Play aria-hidden className="size-5" />}>
                {state === "paused" ? t("resume") : t("listen")}
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => skip(-1)}
              disabled={state === "idle" || index <= 0}
              aria-label={pt("skipPrev")}
              icon={<SkipBack aria-hidden className="size-4" />}
            />
            <Button
              variant="secondary"
              onClick={() => skip(1)}
              disabled={state === "idle" || index >= parts.length - 1}
              aria-label={pt("skipNext")}
              icon={<SkipForward aria-hidden className="size-4" />}
            />
            <Button
              variant="secondary"
              onClick={stop}
              disabled={state === "idle"}
              icon={<Square aria-hidden className="size-4" />}
            >
              {t("stop")}
            </Button>
            <span className="ada-t-caption text-text-3 tabular-nums">{t("duration", { min: minutes })}</span>
          </div>
          <div
            role="progressbar"
            aria-label={t("listen")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-1.5 overflow-hidden rounded-pill bg-bg-sunken"
          >
            <div
              className="h-full origin-[0_50%] bg-brand transition-transform rtl:origin-[100%_50%]"
              style={{ transform: `scaleX(${pct / 100})` }}
            />
          </div>
          {state !== "idle" ? (
            <div className="flex flex-col gap-1 rounded-md bg-bg-sunken p-3" data-testid="digest-now">
              <p className="ada-t-body">{parts[index]}</p>
              {parts[index + 1] ? (
                <p className="ada-t-caption text-text-3">
                  {pt("upNext")}: {parts[index + 1]}
                </p>
              ) : null}
            </div>
          ) : null}
          <details open className="rounded-md border border-border">
            <summary className="ada-t-label flex min-h-11 cursor-pointer items-center px-3">
              {pt("transcript")}
            </summary>
            <ol
              className="flex max-h-72 flex-col gap-0.5 overflow-y-auto p-2"
              data-testid="digest-transcript"
            >
              {parts.map((p, i) => {
                const active = state !== "idle" && i === index;
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: transcript is a static ordered list; the index is its identity
                  <li key={`${i}-${p.slice(0, 24)}`}>
                    <button
                      type="button"
                      ref={active ? activeRef : undefined}
                      aria-current={active ? "true" : undefined}
                      onClick={() => speakFrom(i, speed, voiceUri)}
                      className={`w-full rounded-sm px-2 py-1.5 text-start ada-t-body-sm ${
                        active
                          ? "bg-brand-soft font-semibold text-brand-soft-text"
                          : "text-text-2 hover:bg-bg-sunken"
                      }`}
                    >
                      {p}
                    </button>
                  </li>
                );
              })}
            </ol>
          </details>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <div role="group" aria-label={t("speed")} className="flex items-center gap-1">
              <span className="ada-t-label-sm me-1 text-text-2">{t("speed")}</span>
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={speed === s}
                  onClick={() => changeSpeed(s)}
                  className={`ada-press inline-flex h-11 min-w-11 items-center justify-center rounded-pill px-3 ada-t-label-sm tabular-nums ${speed === s ? "bg-brand text-brand-contrast" : "bg-bg-sunken text-text-1"}`}
                >
                  {s}x
                </button>
              ))}
            </div>
            {voices.length > 1 ? (
              <label className="flex items-center gap-2 ada-t-label-sm text-text-2">
                {t("voice")}
                <select
                  value={voiceUri}
                  onChange={(e) => {
                    setVoiceUri(e.target.value);
                    if (state !== "idle") speakFrom(index, speed, e.target.value);
                  }}
                  className="h-11 max-w-[14rem] rounded-md border border-border-strong bg-surface px-2 text-text-1"
                >
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        </>
      ) : (
        <p className="ada-t-body-sm text-text-2">{t("noVoice")}</p>
      )}
      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
          target="_blank"
          rel="noopener"
          onClick={() => track("share", { target: "whatsapp", surface: "digest" })}
          className="ada-press inline-flex min-h-11 items-center gap-2 rounded-pill border border-border-strong px-4 ada-t-label text-text-1 hover:bg-bg-sunken"
        >
          <MessageCircle aria-hidden className="size-4" />
          {t("whatsapp")}
        </a>
        <Button variant="secondary" onClick={copy} icon={<Link2 aria-hidden className="size-4" />}>
          {t("copy")}
        </Button>
      </div>
    </div>
  );
}
