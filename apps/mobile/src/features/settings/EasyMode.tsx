import { StyleSheet } from "react-native";
import { AppText, Segmented } from "@/components";
import { SENIOR_SCALES, useTheme } from "@/theme";
import { type SKey, useST } from "./senior-strings";
import { Block, Group, SwitchRow } from "./ui";

/**
 * Kolay mod (senior mode): one switch in plain words, then its own settings (text 1.25x / 1.5x / 1.75x,
 * strong colours, read-aloud). Everything persists through the theme provider (ada.senior).
 */
export function EasyModeGroup() {
  const st = useST();
  const { senior, setSenior } = useTheme();
  return (
    <Group title={st("senior.title")}>
      <SwitchRow
        first
        label={st("senior.lead")}
        hint={st("senior.hint")}
        value={senior.enabled}
        onChange={(enabled) => setSenior({ enabled })}
      />
      {senior.enabled ? (
        <>
          <Block>
            <AppText variant="label" color="text2">
              {st("senior.scale")}
            </AppText>
            <Segmented
              items={SENIOR_SCALES.map((s) => ({
                key: String(s),
                label: st(`senior.scale.${s}` as SKey),
              }))}
              value={String(senior.scale)}
              onChange={(v) => setSenior({ scale: Number(v) as (typeof SENIOR_SCALES)[number] })}
              accessibilityLabel={st("senior.scale")}
            />
            <AppText variant="body" style={styles.sample}>
              {st("senior.scale.sample")}
            </AppText>
          </Block>
          <SwitchRow
            label={st("senior.contrast")}
            hint={st("senior.contrastHint")}
            value={senior.highContrast}
            onChange={(highContrast) => setSenior({ highContrast })}
          />
          <SwitchRow
            label={st("senior.readAloud")}
            hint={st("senior.readAloudHint")}
            value={senior.readAloud}
            onChange={(readAloud) => setSenior({ readAloud })}
          />
        </>
      ) : null}
    </Group>
  );
}

const styles = StyleSheet.create({ sample: { paddingTop: 4 } });
