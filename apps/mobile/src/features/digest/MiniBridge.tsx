import { usePathname, useRouter } from "expo-router";
import { useEffect } from "react";
import { MiniPlayerBar, useMiniPlayer } from "@/components";
import { useT } from "@/features/strings";
import { toggle, usePlayer } from "./player";

/** Mounts the digest mini-player above the tab bar whenever a briefing is playing or paused mid-way. */
export function DigestMiniBridge() {
  const t = useT();
  const { setSlot } = useMiniPlayer();
  const router = useRouter();
  const path = usePathname();
  const p = usePlayer();
  const active = p.digest !== null && (p.status !== "idle" || p.index > 0) && path !== "/digest";
  const progress = p.segments.length ? (p.index + 1) / p.segments.length : 0;
  useEffect(() => {
    if (!active || !p.digest) {
      setSlot(null);
      return;
    }
    setSlot(
      <MiniPlayerBar
        title={p.segments[p.index] ?? p.digest.title}
        playing={p.status === "playing"}
        progress={progress}
        timeLabel={t("digest.progress", { current: p.index + 1, total: p.segments.length })}
        onToggle={toggle}
        onOpen={() => router.push("/digest")}
      />,
    );
    return () => setSlot(null);
  }, [active, p.status, p.index, p.digest, p.segments, progress, setSlot, router, t]);
  return null;
}
