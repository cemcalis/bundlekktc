import { Suspense } from "react";
import { Takedowns } from "@/features/admin/screens/Compliance";

export const metadata = { title: "Başvurular" };

export default function Page() {
  return (
    <Suspense>
      <Takedowns />
    </Suspense>
  );
}
