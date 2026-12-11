import { Suspense } from "react";
import { Sponsors } from "@/features/admin/screens/Sponsors";

export const metadata = { title: "Sponsorlar" };

export default function Page() {
  return (
    <Suspense>
      <Sponsors />
    </Suspense>
  );
}
