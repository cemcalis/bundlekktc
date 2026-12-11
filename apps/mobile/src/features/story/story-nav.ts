import { track } from "@/data";
import type { useNav } from "@/features/common/nav";

/** `/haber/slug-id` and `/{category}/slug-id` paths from the API open the matching screen. */
export function openPath(nav: ReturnType<typeof useNav>, path: string) {
  const last = path.split("/").filter(Boolean).pop() ?? "";
  if (path.startsWith("/haber/")) nav.router.push({ pathname: "/story/[ref]", params: { ref: last } });
  else nav.router.push({ pathname: "/article/[ref]", params: { ref: last } });
  track("story_open", { via: "path" });
}
