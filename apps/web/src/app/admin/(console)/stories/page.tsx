import { Suspense } from "react";
import { Stories } from "@/features/admin/screens/Stories";

export const metadata = { title: "Haberler" };

export default function Page() {
  return (
    <Suspense>
      <Stories />
    </Suspense>
  );
}
