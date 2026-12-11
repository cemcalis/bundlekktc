"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { PlusCheckIcon } from "@/components/ui/PlusCheckIcon";
import { useToast } from "@/components/ui/Toast";
import { track } from "@/lib/analytics";
import { useProfile } from "../profile/ProfileProvider";
import { followPackage, unfollowPackage } from "./api";
import { fmt } from "./copy";
import { useCopy } from "./useCopy";

/** Bulk follow of a package (creates the anonymous device lazily on first use). `follows` = items in the package. */
export function PackageFollowButton({
  packageId,
  follows,
  size = "sm",
  block,
}: {
  packageId: string;
  follows: { kind: "source" | "topic" | "district" | "category" | "author"; ref: string }[];
  size?: "sm" | "md";
  block?: boolean;
}) {
  const c = useCopy();
  const p = useProfile();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const have = follows.filter((f) => p.ready && p.isFollowing(f.kind, f.ref)).length;
  const complete = follows.length > 0 && have === follows.length;
  const partial = have > 0 && !complete;

  async function toggle() {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await p.ensureDevice())) throw new Error("device");
      if (complete) {
        await unfollowPackage(packageId);
        toast.show(c.packageRemoved);
      } else {
        const r = await followPackage(packageId);
        track("follow", { id: `package:${packageId}` });
        toast.show(
          r.added.length > 0
            ? [
                fmt(c.packageAdded, { n: r.added.length }),
                r.skipped.length ? fmt(c.packageMuted, { n: r.skipped.length }) : "",
              ]
                .filter(Boolean)
                .join(" · ")
            : c.packageAlready,
        );
      }
      await p.reload();
    } catch {
      toast.show(c.followFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      variant={complete ? "secondary" : "primary"}
      size={size}
      block={block}
      aria-pressed={complete}
      disabled={busy}
      onClick={() => void toggle()}
      icon={<PlusCheckIcon on={complete} className="size-4" />}
    >
      {complete ? c.followingPackage : partial ? c.completePackage : c.followPackage}
    </Button>
  );
}
