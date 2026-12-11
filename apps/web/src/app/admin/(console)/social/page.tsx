import { Suspense } from "react";
import { Social } from "@/features/admin/screens/Social";

export const metadata = { title: "Sosyal merkez" };

export default function Page() {
  return (
    <Suspense>
      <Social />
    </Suspense>
  );
}
