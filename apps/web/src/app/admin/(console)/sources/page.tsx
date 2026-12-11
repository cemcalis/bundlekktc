import { Suspense } from "react";
import { Sources } from "@/features/admin/screens/Sources";

export const metadata = { title: "Kaynaklar" };

export default function Page() {
  return (
    <Suspense>
      <Sources />
    </Suspense>
  );
}
