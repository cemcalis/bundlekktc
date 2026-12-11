import { Vote } from "lucide-react";
import { useTranslations } from "next-intl";

/** Election-period notice (CONTENT-POLICY §9). Shown when config.features.electionMode is on. */
export function ElectionBanner({ text }: { text: string | null }) {
  const t = useTranslations("Shell.election");
  if (!text) return null;
  // The API notice already starts with the label ("Seçim dönemi: ..."): show it once, bold.
  const label = t("label");
  const body = text.startsWith(`${label}:`) ? text.slice(label.length + 1).trimStart() : text;
  return (
    <aside role="note" className="border-b border-info/20 bg-info-soft">
      <div className="ada-container ada-t-body-sm flex items-start gap-2 py-2 text-text-1">
        <Vote aria-hidden className="mt-0.5 size-4 shrink-0 text-info" />
        <p>
          <strong className="font-bold">{label}: </strong>
          {body}
        </p>
      </div>
    </aside>
  );
}
