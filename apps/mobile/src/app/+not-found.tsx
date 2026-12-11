import { useRouter } from "expo-router";
import { EmptyState } from "@/components";
import { useT } from "@/features/strings";

export default function NotFound() {
  const t = useT();
  const router = useRouter();
  return (
    <EmptyState
      title={t("f.notFoundTitle")}
      body={t("f.notFoundBody")}
      actionLabel={t("f.goHome")}
      onAction={() => router.replace("/")}
    />
  );
}
