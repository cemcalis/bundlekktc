"use client";

import { brand } from "@ada/shared";
import { KeyRound } from "lucide-react";
import { useState } from "react";
import { useL } from "./runtime";
import { Btn, Field, Input, Warn } from "./ui";

export function LoginForm({ next }: { next: string }) {
  const L = useL();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/admin/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ token }),
      });
      if (res.ok) {
        window.location.assign(next);
        return;
      }
      const j = (await res.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      setError(
        res.status === 429
          ? L("Çok fazla deneme. Biraz bekleyip tekrar deneyin.", "Too many attempts. Wait a bit and retry.")
          : res.status === 401
            ? L("Anahtar hatalı.", "Wrong token.")
            : (j?.error?.message ?? L("Giriş başarısız.", "Sign-in failed.")),
      );
    } catch {
      setError(L("Sunucuya ulaşılamadı.", "Could not reach the server."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4 py-10">
      <div className="text-center">
        <div className="ada-t-h1">{brand.name}</div>
        <p className="mt-1 text-[0.875rem] text-text-2">
          {L("Yönetim paneli girişi", "Admin console sign-in")}
        </p>
      </div>
      <form
        onSubmit={submit}
        className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-5 shadow-[var(--ada-shadow-e2)]"
      >
        <Field label={L("Yönetici anahtarı", "Admin token")}>
          {(id) => (
            <Input
              id={id}
              type="password"
              name="token"
              autoComplete="current-password"
              autoFocus
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          )}
        </Field>
        {error ? <Warn tone="bad">{error}</Warn> : null}
        <Btn
          type="submit"
          variant="primary"
          loading={busy}
          disabled={!token}
          icon={<KeyRound className="size-4" />}
        >
          {L("Giriş yap", "Sign in")}
        </Btn>
      </form>
      <p className="text-center text-[0.8125rem] text-text-3">
        {L("Oturum 8 saat sürer ve kullandıkça uzar.", "Sessions last 8 hours and extend while in use.")}
      </p>
    </main>
  );
}
