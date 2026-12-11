"use client";

import { LOCALES } from "@ada/shared";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { dirOf } from "@/i18n/locales";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LanguageButton } from "./LanguageButton";

/** Radix dropdown (code-split from LanguageSwitcher, which shows an identical static button until this loads). */
export function LanguageMenu({ className, defaultOpen }: { className?: string; defaultOpen?: boolean }) {
  const t = useTranslations("Shell.language");
  const current = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [pending, start] = useTransition();

  return (
    <Menu.Root defaultOpen={defaultOpen} dir={dirOf(current)}>
      <Menu.Trigger asChild>
        <LanguageButton className={className} pending={pending} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="ada-pop z-[var(--ada-z-dropdown)] min-w-52 ada-glass-panel rounded-lg p-1.5"
        >
          <Menu.Label className="ada-t-overline px-3 py-1.5 text-text-3">{t("label")}</Menu.Label>
          <Menu.RadioGroup
            value={current}
            onValueChange={(code) => {
              try {
                localStorage.setItem("ada-lang-hint", "1"); // a deliberate choice ends the suggestion hint
              } catch {}
              const search = typeof window === "undefined" ? "" : window.location.search;
              start(() => router.replace(`${pathname}${search}`, { locale: code as never }));
            }}
          >
            {LOCALES.map((l) => (
              <Menu.RadioItem
                key={l.code}
                value={l.code}
                lang={l.code}
                dir={l.dir}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-3 text-sm outline-none data-[highlighted]:bg-bg-sunken data-[state=checked]:font-bold"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{l.nativeName}</span>
                  {!l.complete ? (
                    <span className="ada-t-caption block text-text-3">{t("partial")}</span>
                  ) : null}
                </span>
                <Menu.ItemIndicator>
                  <Check aria-hidden className="size-4 text-brand" />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
