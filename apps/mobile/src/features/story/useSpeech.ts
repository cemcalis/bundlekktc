import * as Speech from "expo-speech";
import { useCallback, useEffect, useRef, useState } from "react";
import { chunkForSpeech } from "@/features/settings/speech-chunks";

/** Sentence-by-sentence device TTS with a cancel token (a stale chunk never restarts playback). */
export function useSpeech(text: string, language: string) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const token = useRef(0);
  const stop = useCallback(() => {
    token.current += 1;
    Speech.stop().catch(() => undefined);
    setPlaying(false);
  }, []);
  useEffect(() => stop, [stop]);
  const play = useCallback(() => {
    const parts = chunkForSpeech(text);
    if (parts.length === 0) return;
    const mine = ++token.current;
    setFailed(false);
    setPlaying(true);
    const next = (i: number) => {
      if (mine !== token.current) return;
      if (i >= parts.length) return setPlaying(false);
      Speech.speak(parts[i] as string, {
        language,
        onDone: () => next(i + 1),
        onStopped: () => {
          if (mine === token.current) setPlaying(false);
        },
        onError: () => {
          if (mine !== token.current) return;
          setPlaying(false);
          setFailed(true);
        },
      });
    };
    next(0);
  }, [text, language]);
  return { playing, failed, play, stop, toggle: playing ? stop : play };
}
