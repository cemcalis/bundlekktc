import { mapSitePath } from "@/features/push/push";

/** Universal links (https://<domain>/haber/...) and ada:// URLs are translated to the app's own routes. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return mapSitePath(path) ?? path;
}
