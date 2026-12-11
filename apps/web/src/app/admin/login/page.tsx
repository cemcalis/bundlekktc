import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminDisabled } from "@/features/admin/AdminDisabled";
import { LoginForm } from "@/features/admin/LoginForm";
import { readAdminConfig, SESSION_COOKIE, verifySession } from "@/lib/admin/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Giriş" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const cfg = readAdminConfig();
  if (!cfg.enabled) return <AdminDisabled missing={cfg.missing} />;
  const { next } = await searchParams;
  const safeNext = next?.startsWith("/admin") && !next.startsWith("//") ? next : "/admin";
  if (verifySession((await cookies()).get(SESSION_COOKIE)?.value, cfg.secret)) redirect(safeNext);
  return <LoginForm next={safeNext} />;
}
