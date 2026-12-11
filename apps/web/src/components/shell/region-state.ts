"use client";

import { REGIONS, type Region } from "@ada/shared";
import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";

/** Region lives in the URL (`?region=tr|world`; kktc = no param) so every view is shareable/crawlable-safe. */
export function parseRegion(value: string | null | undefined): Region {
  return (REGIONS as readonly string[]).includes(value ?? "") ? (value as Region) : "kktc";
}

export function useRegionState() {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const region = parseRegion(params.get("region"));
  const set = (next: Region) => {
    const q = new URLSearchParams(params.toString());
    if (next === "kktc") q.delete("region");
    else q.set("region", next);
    q.delete("page");
    const qs = q.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  return { region, set };
}
