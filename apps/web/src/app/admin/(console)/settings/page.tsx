import { Suspense } from "react";
import { SettingsScreen } from "@/features/admin/screens/Settings";

export const metadata = { title: "Ayarlar" };

export default function Page() {
  return (
    <Suspense>
      <SettingsScreen />
    </Suspense>
  );
}
