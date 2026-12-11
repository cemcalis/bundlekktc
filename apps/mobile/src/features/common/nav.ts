import { useRouter } from "expo-router";
import { useMemo } from "react";

interface Refable {
  slug: string;
  shortId: string;
}
export const refOf = (x: Refable) => `${x.slug}-${x.shortId}`;

/** Typed navigation helpers shared by every screen. */
export function useNav() {
  const router = useRouter();
  return useMemo(
    () => ({
      router,
      story: (x: Refable) => router.push({ pathname: "/story/[ref]", params: { ref: refOf(x) } }),
      article: (x: Refable) => router.push({ pathname: "/article/[ref]", params: { ref: refOf(x) } }),
      service: (kind: string) => router.push({ pathname: "/service/[kind]", params: { kind } }),
      back: () => (router.canGoBack() ? router.back() : router.replace("/")),
    }),
    [router],
  );
}
