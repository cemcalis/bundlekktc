import { useRouter } from "expo-router";
import { EmptyState } from "@/components";
import { usePT } from "@/features/catalog/strings";
import { storeHref } from "@/features/reader/href";

/** For You with nothing followed yet: honest empty state with the way to fix it. */
export function ForYouEmpty() {
  const t = usePT();
  const router = useRouter();
  return (
    <EmptyState
      body={t("p.foryou.empty")}
      actionLabel={t("p.foryou.cta")}
      onAction={() => router.push(storeHref())}
    />
  );
}
