import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminDisabled } from "@/features/admin/AdminDisabled";
import { CsrfBridge } from "@/features/admin/runtime";
import { AdminShell } from "@/features/admin/Shell";
import { csrfFor, readAdminConfig, SESSION_COOKIE, verifySession } from "@/lib/admin/session";

export const dynamic = "force-dynamic";

/** Defence in depth: the proxy already redirects, but the layout never renders console UI without a session. */
export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const cfg = readAdminConfig();
  if (!cfg.enabled) return <AdminDisabled missing={cfg.missing} />;
  const session = verifySession((await cookies()).get(SESSION_COOKIE)?.value, cfg.secret);
  if (!session) redirect("/admin/login");
  return (
    <>
      <CsrfBridge token={csrfFor(session.sid, cfg.secret)} />
      <AdminShell>{children}</AdminShell>
    </>
  );
}
