"use client";

import { brand } from "@ada/shared";
import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { track } from "@/lib/analytics";

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** PWA install entry: native prompt where supported, Safari hint on iOS, "installed" state otherwise. */
export function InstallCard() {
  const t = useTranslations("Rest.me");
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    setInstalled(matchMedia("(display-mode: standalone)").matches);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  if (!evt && !installed && !ios) return null;
  return (
    <section aria-labelledby="install" className="flex items-center gap-4 rounded-lg ada-card p-4">
      <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-soft-text">
        <Download aria-hidden className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="install" className="ada-t-label">
          {t("install")}
        </h2>
        <p className="ada-t-body-sm text-text-2">
          {installed ? t("installed") : evt ? t("installText", { brand: brand.name }) : t("installIos")}
        </p>
      </div>
      {evt && !installed ? (
        <Button
          size="sm"
          onClick={async () => {
            track("install_prompt", { on: true });
            await evt.prompt();
            await evt.userChoice;
            setEvt(null);
          }}
        >
          {t("installCta")}
        </Button>
      ) : null}
    </section>
  );
}
