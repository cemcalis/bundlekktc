"use client";

import { brand } from "@ada/shared";
import { ShieldOff } from "lucide-react";
import { useL } from "./runtime";
import { Mono } from "./ui";

/** Shown when ADA_ADMIN_TOKEN / ADA_SESSION_SECRET are unset: the console is off, nothing is reachable. */
export function AdminDisabled({ missing }: { missing: string[] }) {
  const L = useL();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="inline-flex size-14 items-center justify-center rounded-full bg-warning-soft text-warning">
        <ShieldOff className="size-7" aria-hidden />
      </span>
      <h1 className="ada-t-h2">{L("Yönetim paneli kapalı", "Admin console is disabled")}</h1>
      <p className="text-[0.9375rem] text-text-2">
        {L(
          `${brand.name} yönetim paneli, sunucuda yönetici anahtarı tanımlanana kadar kapalıdır.`,
          `The ${brand.name} admin console stays off until the server has an admin token configured.`,
        )}
      </p>
      <p className="flex flex-wrap items-center justify-center gap-1.5 text-[0.875rem] text-text-2">
        {L("Eksik ortam değişkenleri:", "Missing environment variables:")}
        {missing.map((m) => (
          <Mono key={m}>{m}</Mono>
        ))}
      </p>
      <p className="text-[0.8125rem] text-text-3">
        {L(
          "ADA_SESSION_SECRET en az 32 karakter olmalıdır.",
          "ADA_SESSION_SECRET must be at least 32 characters.",
        )}
      </p>
    </main>
  );
}
