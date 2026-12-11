import { useTranslations } from "next-intl";
import { ButtonLink } from "@/components/ui/Button";
import { Hero3D } from "@/features/visual3d/Hero3D";

export default function NotFound() {
  const t = useTranslations("Ui.notFound");
  return (
    <div data-growth-off="" className="ada-container flex flex-col items-center gap-4 py-20 text-center">
      <Hero3D size="14rem" />
      <p className="ada-t-overline text-text-3">404</p>
      <h1 className="ada-t-h2">{t("title")}</h1>
      <p className="ada-t-body max-w-[40ch] text-text-2">{t("text")}</p>
      <ButtonLink href="/">{t("home")}</ButtonLink>
    </div>
  );
}
