import { Suspense } from "react";
import { DigestScreen } from "@/features/admin/screens/Digest";

export const metadata = { title: "Özet" };

export default function Page() {
  return (
    <Suspense>
      <DigestScreen />
    </Suspense>
  );
}
