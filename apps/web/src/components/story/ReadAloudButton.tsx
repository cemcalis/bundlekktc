"use client";

import { Headphones, Square } from "lucide-react";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { getEasyCopy } from "@/features/settings/easy-copy";

/** Sentence-sized chunks: long utterances stall in some browsers and cannot be stopped cleanly. */
export function chunkForSpeech(text: string, max = 220): string[] {
  const sentences = text
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?…])\s+/)
    .filter(Boolean);
  const out: string[] = [];
  for (const s of sentences) {
    if (s.length <= max) out.push(s);
    else for (let i = 0; i < s.length; i += max) out.push(s.slice(i, i + max));
  }
  return out;
}

/**
 * Big "Dinle" button (Web Speech API). Reads only our own text (neutral headline, AI summary, key points).
 * Shows for everyone as a normal button; in Kolay mod it is a 72 px block (CSS `.ada-listen`). Hidden when the
 * browser has no speech synthesis, or when Kolay mod is on with read-aloud switched off.
 */
export function ReadAloudButton({ text, className }: { text: string; className?: string }) {
  const locale = useLocale();
  const c = getEasyCopy(locale);
  const [supported, setSupported] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const token = useRef(0);

  useEffect(() => {
    setSupported(typeof window !== "undefined" && "speechSynthesis" in window);
    return () => {
      token.current += 1;
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    token.current += 1;
    window.speechSynthesis.cancel();
    setPlaying(false);
  }, []);

  const play = useCallback(() => {
    const parts = chunkForSpeech(text);
    if (parts.length === 0) return;
    const mine = ++token.current;
    setFailed(false);
    setPlaying(true);
    window.speechSynthesis.cancel();
    const lang = "tr-TR"; // the spoken text is our Turkish story text in every UI language
    const voice = window.speechSynthesis
      .getVoices()
      .find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2)));
    const next = (i: number) => {
      if (mine !== token.current) return;
      if (i >= parts.length) return setPlaying(false);
      const u = new SpeechSynthesisUtterance(parts[i]);
      u.lang = lang;
      if (voice) u.voice = voice;
      u.onend = () => next(i + 1);
      u.onerror = () => {
        if (mine !== token.current) return;
        setPlaying(false);
        setFailed(true);
      };
      window.speechSynthesis.speak(u);
    };
    next(0);
  }, [text, locale]);

  if (!supported || !text.trim()) return null;
  return (
    <div className={`ada-listen-wrap flex flex-col gap-2 ${className ?? ""}`}>
      <button
        type="button"
        onClick={playing ? stop : play}
        aria-pressed={playing}
        aria-describedby="ada-listen-hint"
        className={`ada-listen ada-press inline-flex min-h-11 items-center justify-center gap-3 rounded-pill border-2 px-6 font-semibold ${playing ? "border-breaking bg-breaking text-on-breaking" : "border-brand bg-brand text-brand-contrast"}`}
      >
        {playing ? <Square aria-hidden className="size-5" /> : <Headphones aria-hidden className="size-5" />}
        {playing ? c.stop : c.listen}
      </button>
      <span id="ada-listen-hint" className="sr-only">
        {c.listenHint}
      </span>
      {failed ? (
        <p role="status" className="ada-t-body text-breaking">
          {c.listenUnavailable}
        </p>
      ) : null}
    </div>
  );
}
