import { BookOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** Entry to /okuyucu/{slug}-{shortId} (clean reading view of our own summary and synthesis). */
export function ReaderLink({ slugId }: { shortId?: string; slugId: string }) {
  const t = useTranslations("Parity.summary");
  return (
    <Link
      href={`/okuyucu/${slugId}`}
      className="ada-t-label-sm inline-flex min-h-11 items-center gap-1.5 rounded-pill border border-border px-3 text-text-1 hover:bg-bg-sunken"
    >
      <BookOpen aria-hidden className="size-4" />
      {t("reader")}
    </Link>
  );
}
