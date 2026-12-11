import * as Speech from "expo-speech";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { AppText, Icon, PressableScale } from "@/components";
import { useTheme } from "@/theme";
import { useST } from "./senior-strings";
import { chunkForSpeech } from "./speech-chunks";

// the spoken story text is Turkish in every UI language
const language = "tr-TR";

/**
 * Big "Dinle" button (Kolay mod): reads the given text with the device voice in the app language.
 * Only our own words are read (neutral headline + AI summary + key points), never publisher text.
 * Renders nothing unless Kolay mod has read-aloud on, or `always` is set.
 */
export function ReadAloudButton({ text, always }: { text: string; always?: boolean }) {
  const st = useST();
  const { colors, radii, senior } = useTheme();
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
  }, [text]);

  if (!always && !(senior.enabled && senior.readAloud)) return null;
  if (!text.trim()) return null;
  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={playing ? st("listen.stop") : st("listen.play")}
        accessibilityHint={st("listen.hint")}
        accessibilityState={{ selected: playing }}
        onPress={playing ? stop : play}
        style={[
          styles.btn,
          { backgroundColor: playing ? colors.breaking : colors.brand, borderRadius: radii.pill },
        ]}
      >
        <Icon
          name={playing ? "X" : "Headphones"}
          size={30}
          color={playing ? "onBreaking" : "brandContrast"}
        />
        <AppText variant="h3" color={playing ? "onBreaking" : "brandContrast"}>
          {playing ? st("listen.stop") : st("listen.play")}
        </AppText>
      </PressableScale>
      {failed ? (
        <AppText variant="body" color="breaking" accessibilityLiveRegion="polite">
          {st("listen.unavailable")}
        </AppText>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 72,
    paddingHorizontal: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    alignSelf: "stretch",
  },
});
