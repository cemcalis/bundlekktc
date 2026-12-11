"use client";

import { brand } from "@ada/shared";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  BarChart3,
  Bell,
  BellRing,
  CalendarDays,
  Gavel,
  Languages,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Monitor,
  Moon,
  MoonStar,
  Newspaper,
  Rss,
  Settings,
  Share2,
  SquarePen,
  Sun,
  Vote,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import {
  parseThemeMode,
  serializeThemeCookie,
  THEME_COOKIE,
  THEME_MODES,
  type ThemeMode,
  themeInitScript,
} from "@/lib/theme";
import { adminFetch, useAdminQuery } from "./client";
import { useL, useLang } from "./runtime";
import { Badge } from "./ui";

interface HealthLite {
  election?: { enabled: boolean };
  queues?: { openTakedowns?: number; takedownsOverdue?: number; reportsUnhandled?: number };
}

interface NavItem {
  href: string;
  tr: string;
  en: string;
  icon: ReactNode;
  badge?: "takedowns" | "push";
}

const ic = "size-[18px] shrink-0";
const GROUPS: { tr: string; en: string; items: NavItem[] }[] = [
  {
    tr: "Genel",
    en: "Overview",
    items: [{ href: "/admin", tr: "Panel", en: "Dashboard", icon: <LayoutDashboard className={ic} /> }],
  },
  {
    tr: "İçerik",
    en: "Content",
    items: [
      { href: "/admin/sources", tr: "Kaynaklar", en: "Sources", icon: <Rss className={ic} /> },
      { href: "/admin/stories", tr: "Haberler", en: "Stories", icon: <Newspaper className={ic} /> },
    ],
  },
  {
    tr: "Uyum",
    en: "Compliance",
    items: [
      {
        href: "/admin/takedowns",
        tr: "Başvurular",
        en: "Takedowns",
        icon: <Gavel className={ic} />,
        badge: "takedowns",
      },
      {
        href: "/admin/corrections",
        tr: "Düzeltmeler",
        en: "Corrections",
        icon: <SquarePen className={ic} />,
      },
    ],
  },
  {
    tr: "Dağıtım",
    en: "Distribution",
    items: [
      {
        href: "/admin/push",
        tr: "Anlık bildirimler",
        en: "Push Studio",
        icon: <BellRing className={ic} />,
        badge: "push",
      },
      { href: "/admin/alerts", tr: "Uyarılar", en: "Alerts", icon: <Bell className={ic} /> },
      { href: "/admin/social", tr: "Sosyal merkez", en: "Social center", icon: <Share2 className={ic} /> },
      { href: "/admin/digest", tr: "Özet", en: "Digest", icon: <CalendarDays className={ic} /> },
    ],
  },
  {
    tr: "Büyüme",
    en: "Growth",
    items: [
      { href: "/admin/analytics", tr: "Analitik", en: "Analytics", icon: <BarChart3 className={ic} /> },
      { href: "/admin/sponsors", tr: "Sponsorlar", en: "Sponsors", icon: <Megaphone className={ic} /> },
    ],
  },
  {
    tr: "Sistem",
    en: "System",
    items: [{ href: "/admin/settings", tr: "Ayarlar", en: "Settings", icon: <Settings className={ic} /> }],
  },
];

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const L = useL();
  const { data } = useAdminQuery<HealthLite>(["health"], "health", { refetchMs: 60_000 });
  const urgent = (data?.queues?.openTakedowns ?? 0) + (data?.queues?.reportsUnhandled ?? 0);
  const overdue = (data?.queues?.takedownsOverdue ?? 0) > 0;
  const push = useAdminQuery<{ stats: { pendingApproval: number } }>(["push", "overview"], "push/overview", {
    refetchMs: 30_000,
  });
  const pushPending = push.data?.stats.pendingApproval ?? 0;
  return (
    <nav aria-label={L("Yönetim menüsü", "Admin menu")} className="flex flex-col gap-4">
      {GROUPS.map((g) => (
        <div key={g.en}>
          <div className="ada-t-overline px-3 pb-1 text-text-3">{L(g.tr, g.en)}</div>
          <ul className="flex flex-col gap-0.5">
            {g.items.map((it) => {
              const active =
                it.href === "/admin" ? path === "/admin" : path === it.href || path.startsWith(`${it.href}/`);
              return (
                <li key={it.href}>
                  <Link
                    href={it.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-10 items-center gap-2.5 rounded-md px-3 text-[0.9375rem] font-medium transition-colors",
                      active
                        ? "bg-brand-soft text-brand-soft-text"
                        : "text-text-2 hover:bg-bg-sunken hover:text-text-1",
                    )}
                  >
                    {it.icon}
                    <span className="min-w-0 flex-1 truncate">{L(it.tr, it.en)}</span>
                    {it.badge === "takedowns" && urgent > 0 ? (
                      <Badge tone={overdue ? "bad" : "warn"}>{urgent}</Badge>
                    ) : null}
                    {it.badge === "push" && pushPending > 0 ? <Badge tone="warn">{pushPending}</Badge> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  const L = useL();
  return (
    <Link href="/admin" className="flex items-center gap-2 px-3">
      <span className="ada-t-h3 text-text-1">{brand.name}</span>
      <span className="rounded-xs bg-bg-sunken px-1.5 py-0.5 text-[0.8125rem] font-bold uppercase tracking-wider text-text-2">
        {L("Yönetim", "Admin")}
      </span>
    </Link>
  );
}

function ThemeButton() {
  const L = useL();
  const [mode, setMode] = useState<ThemeMode>("system");
  useEffect(() => {
    const m = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=([^;]*)`));
    setMode(parseThemeMode(m?.[1]));
  }, []);
  const next = () => {
    const n: ThemeMode = THEME_MODES[(THEME_MODES.indexOf(mode) + 1) % THEME_MODES.length] ?? "system";
    // biome-ignore lint/suspicious/noDocumentCookie: plain cookie so the server can read it on the next request
    document.cookie = serializeThemeCookie(n);
    setMode(n);
    // re-run the static pre-paint script so data-theme / color-scheme follow
    new Function(themeInitScript)();
  };
  const label = L("Tema", "Theme");
  return (
    <button
      type="button"
      onClick={next}
      aria-label={`${label}: ${mode}`}
      title={`${label}: ${mode}`}
      className="inline-flex size-10 items-center justify-center rounded-md text-text-2 hover:bg-bg-sunken hover:text-text-1"
    >
      {mode === "dark" ? (
        <Moon className="size-[18px]" />
      ) : mode === "light" ? (
        <Sun className="size-[18px]" />
      ) : mode === "auto" ? (
        <MoonStar className="size-[18px]" />
      ) : (
        <Monitor className="size-[18px]" />
      )}
    </button>
  );
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const L = useL();
  const { lang, setLang } = useLang();
  const { data } = useAdminQuery<HealthLite>(["health"], "health", { refetchMs: 60_000 });
  const [busy, setBusy] = useState(false);
  const logout = async () => {
    setBusy(true);
    try {
      await adminFetch("DELETE", "session");
    } finally {
      window.location.assign("/admin/login");
    }
  };
  return (
    <div className="sticky top-0 z-[var(--ada-z-sticky)] flex min-h-14 items-center gap-2 border-b border-border bg-bg/95 px-3 backdrop-blur sm:px-5">
      <button
        type="button"
        onClick={onMenu}
        aria-label={L("Menü", "Menu")}
        className="inline-flex size-10 items-center justify-center rounded-md text-text-1 hover:bg-bg-sunken lg:hidden"
      >
        <Menu className="size-5" />
      </button>
      <div className="lg:hidden">
        <Brand />
      </div>
      <div className="ms-auto flex items-center gap-1">
        {data?.election?.enabled ? (
          <Link href="/admin/settings" className="me-1">
            <Badge tone="bad" className="px-2.5 py-1">
              <Vote className="size-3.5" aria-hidden />
              {L("Seçim modu AÇIK", "Election mode ON")}
            </Badge>
          </Link>
        ) : null}
        <button
          type="button"
          onClick={() => setLang(lang === "tr" ? "en" : "tr")}
          aria-label={L("Dil: Türkçe", "Language: English")}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-[0.875rem] font-semibold text-text-2 hover:bg-bg-sunken hover:text-text-1"
        >
          <Languages className="size-[18px]" aria-hidden />
          {lang.toUpperCase()}
        </button>
        <ThemeButton />
        <button
          type="button"
          onClick={logout}
          disabled={busy}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-[0.875rem] font-semibold text-text-2 hover:bg-bg-sunken hover:text-text-1 disabled:opacity-50"
        >
          <LogOut className="size-[18px]" aria-hidden />
          <span className="hidden sm:inline">{L("Çıkış", "Sign out")}</span>
        </button>
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const L = useL();
  const [open, setOpen] = useState(false);
  const path = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: close the drawer after any navigation
  useEffect(() => setOpen(false), [path]);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-5 overflow-y-auto border-e border-border bg-surface py-4 lg:flex">
        <Brand />
        <div className="px-2">
          <NavList />
        </div>
      </aside>
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--ada-z-modal)] bg-overlay lg:hidden" />
          <DialogPrimitive.Content className="fixed inset-y-0 start-0 z-[var(--ada-z-modal)] flex w-[260px] max-w-[85vw] flex-col gap-4 overflow-y-auto bg-surface-raised py-4 shadow-[var(--ada-shadow-e4)] lg:hidden">
            <DialogPrimitive.Title className="sr-only">
              {L("Yönetim menüsü", "Admin menu")}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">
              {L("Sayfalar", "Pages")}
            </DialogPrimitive.Description>
            <div className="flex items-center justify-between pe-2">
              <Brand />
              <DialogPrimitive.Close
                aria-label={L("Kapat", "Close")}
                className="rounded-md p-2 text-text-2 hover:bg-bg-sunken"
              >
                <X className="size-5" />
              </DialogPrimitive.Close>
            </div>
            <div className="px-2">
              <NavList onNavigate={() => setOpen(false)} />
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
      <div className="min-w-0">
        <TopBar onMenu={() => setOpen(true)} />
        <main id="main" className="mx-auto w-full max-w-[1280px] px-3 py-5 sm:px-5 sm:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
