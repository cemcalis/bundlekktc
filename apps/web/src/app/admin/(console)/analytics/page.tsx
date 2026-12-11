import { Suspense } from "react";
import { Analytics } from "@/features/admin/screens/Analytics";

export const metadata = { title: "Analitik" };

export default function Page() {
  return (
    <Suspense>
      <Analytics />
    </Suspense>
  );
}
