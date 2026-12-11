import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/ui/Button";
import { DomeIllustration } from "@/components/ui/States";

/** Body of the 410 page (HTTP 410 is set by the proxy, see lib/gone). */
export async function GonePage() {
  const t = await getTranslations("Ui.gone");
  const n = await getTranslations("Ui.notFound");
  return (
    <div className="ada-container flex flex-col items-center gap-4 py-20 text-center">
      <DomeIllustration className="size-28" tone="warn" />
      <p className="ada-t-overline text-text-3">410</p>
      <h1 className="ada-t-h2">{t("title")}</h1>
      <p className="ada-t-body max-w-[44ch] text-text-2">{t("text")}</p>
      <ButtonLink href="/">{n("home")}</ButtonLink>
    </div>
  );
}
