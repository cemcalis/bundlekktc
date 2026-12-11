"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { INITIAL, type PlayerState, RATES, reduce, type Track, textAt } from "./machine";

const RATE_KEY = "ada-briefing-rate";
const VOICE_KEY = "ada-briefing-voice";

export interface VoiceOption {
  uri: string;
  name: string;
}

const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage blocked */
    }
  },
};

/**
 * Drives the Web Speech API from the player state machine: one utterance per sentence, so previous/next
 * story, speed and voice changes take effect at once. `supported` is false where speechSynthesis is missing
 * (the page then stays a plain, readable list).
 */
export function useBriefingSpeech(track: Track, lang: string) {
  const [state, dispatch] = useReducer(
    (s: PlayerState, a: Parameters<typeof reduce>[2]) => reduce(track, s, a),
    INITIAL,
  );
  const [supported, setSupported] = useState(true);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [voiceUri, setVoiceUri] = useState("");
  const [noVoice, setNoVoice] = useState(false);
  const sentenceAt = useRef(0);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    const saved = Number(store.get(RATE_KEY));
    if ((RATES as readonly number[]).includes(saved)) dispatch({ type: "rate", rate: saved });
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
      return;
    }
    const synth = window.speechSynthesis;
    const load = () => {
      const all = synth.getVoices();
      const base = lang.slice(0, 2).toLowerCase();
      const mine = all.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(base));
      voicesRef.current = mine;
      setVoices(mine.map((v) => ({ uri: v.voiceURI, name: v.name })));
      setNoVoice(all.length > 0 && mine.length === 0);
      const saved = store.get(VOICE_KEY);
      setVoiceUri(
        (cur) =>
          cur ||
          mine.find((v) => v.voiceURI === saved)?.voiceURI ||
          mine.find((v) => v.default)?.voiceURI ||
          mine[0]?.voiceURI ||
          "",
      );
    };
    load();
    synth.addEventListener("voiceschanged", load);
    const stop = () => synth.cancel();
    window.addEventListener("pagehide", stop);
    return () => {
      synth.removeEventListener("voiceschanged", load);
      window.removeEventListener("pagehide", stop);
      synth.cancel();
    };
  }, [lang]);

  // The speech engine follows the state: playing speaks the current sentence, anything else silences it.
  useEffect(() => {
    if (!supported || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    if (state.status !== "playing") {
      synth.cancel();
      return;
    }
    const u = new SpeechSynthesisUtterance(textAt(track, state.index));
    u.lang = lang;
    u.rate = state.rate;
    const v = voicesRef.current.find((x) => x.voiceURI === voiceUri);
    if (v) u.voice = v;
    u.onend = () => dispatch({ type: "sentenceDone" });
    u.onerror = (e) => {
      if (e.error !== "canceled" && e.error !== "interrupted") dispatch({ type: "pause" });
    };
    sentenceAt.current = Date.now();
    synth.cancel();
    synth.speak(u);
    return () => {
      u.onend = null;
      u.onerror = null;
    };
  }, [supported, state.status, state.index, state.rate, voiceUri, track, lang]);

  return useMemo(
    () => ({
      state,
      dispatch,
      supported,
      voices,
      voiceUri,
      noVoice,
      sentenceAt,
      setRate: (rate: number) => {
        dispatch({ type: "rate", rate });
        store.set(RATE_KEY, String(rate));
      },
      setVoice: (uri: string) => {
        setVoiceUri(uri);
        store.set(VOICE_KEY, uri);
      },
    }),
    [state, supported, voices, voiceUri, noVoice],
  );
}
