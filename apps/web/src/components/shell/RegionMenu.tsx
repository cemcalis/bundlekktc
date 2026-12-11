"use client";

import { REGIONS, type Region } from "@ada/shared";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { dirOf } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { RegionButton } from "./RegionButton";
import { useRegionState } from "./region-state";

/** Radix dropdown (code-split from RegionSwitcher, which shows an identical static button until this loads). */
export function RegionMenu({ defaultOpen }: { defaultOpen?: boolean }) {
  const t = useTranslations("Shell.region");
  const { region, set } = useRegionState();
  const dir = dirOf(useLocale());
  const options = REGIONS.map((r) => ({ value: r, label: t(r) }));
  return (
    <Menu.Root defaultOpen={defaultOpen} dir={dir}>
      <Menu.Trigger asChild>
        <RegionButton region={region} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={8}
          className="ada-pop ada-glass-panel z-[var(--ada-z-dropdown)] min-w-44 rounded-lg p-1.5"
        >
          <Menu.RadioGroup value={region} onValueChange={(v) => set(v as Region)}>
            {options.map((o) => (
              <Menu.RadioItem
                key={o.value}
                value={o.value}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-sm px-3 text-sm outline-none data-[highlighted]:bg-bg-sunken data-[state=checked]:font-bold"
              >
                {o.label}
                <Menu.ItemIndicator>
                  <Check aria-hidden className="size-4 text-brand" />
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
          <Menu.Item asChild>
            <Link
              href="/?region=world"
              locale="en"
              hrefLang="en"
              className="flex min-h-11 items-center rounded-sm px-3 text-sm outline-none data-[highlighted]:bg-bg-sunken"
            >
              {t("global")}
            </Link>
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
