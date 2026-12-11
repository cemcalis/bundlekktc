import { Suspense } from "react";
import { Alerts } from "@/features/admin/screens/Alerts";

export const metadata = { title: "Uyarılar" };

export default function Page() {
  return (
    <Suspense>
      <Alerts />
    </Suspense>
  );
}
