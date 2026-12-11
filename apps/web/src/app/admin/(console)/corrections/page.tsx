import { Suspense } from "react";
import { Corrections } from "@/features/admin/screens/Compliance";

export const metadata = { title: "Düzeltmeler" };

export default function Page() {
  return (
    <Suspense>
      <Corrections />
    </Suspense>
  );
}
