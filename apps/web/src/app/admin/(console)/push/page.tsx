import { Suspense } from "react";
import { PushStudio } from "@/features/admin/screens/PushStudio";

export const metadata = { title: "Anlık bildirimler" };

export default function Page() {
  return (
    <Suspense>
      <PushStudio />
    </Suspense>
  );
}
