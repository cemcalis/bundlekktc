// biome-ignore-all lint/security/noDangerouslySetInnerHtml: HTML is rendered at build time from the repository's own docs/legal/*.md (trusted, no user input)
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { asLocale } from "../common/locale";
import { PlainPage } from "../common/PlainPage";
import { legalDescription } from "./description";

import { type Doc, type LegalSlug, legalDoc } from "./docs";

export type { LegalSlug };
export { legalDoc };

export const PROSE =
  "ada-prose text-text-1 [&_a]:underline [&_a]:underline-offset-4 [&_blockquote]:border-s-4 [&_blockquote]:border-border-strong [&_blockquote]:ps-4 [&_blockquote]:text-text-2 [&_code]:rounded [&_code]:bg-bg-sunken [&_code]:px-1 [&_li]:my-1 [&_ol]:ps-6 [&_ol]:list-decimal [&_strong]:font-semibold [&_table]:w-full [&_table]:text-[0.875rem] [&_td]:border [&_td]:border-border [&_td]:p-2 [&_td]:align-top [&_th]:border [&_th]:border-border [&_th]:bg-bg-sunken [&_th]:p-2 [&_th]:text-start [&_ul]:ps-6 [&_ul]:list-disc [&_.ada-table-wrap]:overflow-x-auto [&_mark]:rounded [&_mark]:bg-warning-soft [&_mark]:px-1 [&_mark]:text-warning";

export async function LegalBody({ doc, children }: { doc: Doc; children?: ReactNode }) {
  const t = await getTranslations("Rest.legal");
  return (
    <div className="flex max-w-[78ch] flex-col gap-4">
      {doc.draft ? (
        <p
          role="note"
          className="ada-t-body-sm rounded-md border border-warning bg-warning-soft p-3 text-warning"
        >
          <b>{t("draft")}</b>: {t("draftNote")}
        </p>
      ) : null}
      <div className={PROSE} dangerouslySetInnerHTML={{ __html: doc.html }} />
      {children}
    </div>
  );
}

export async function LegalPage({ slug, locale }: { slug: LegalSlug; locale: string }) {
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.legal" });
  const { doc, fallback } = legalDoc(slug, locale);
  return (
    <PlainPage title={doc.title} lead={fallback ? t("onlyTr") : undefined} path={`/${slug}`}>
      <LegalBody doc={doc} />
    </PlainPage>
  );
}

export function legalMetadataInput(slug: LegalSlug, locale: string) {
  const { doc } = legalDoc(slug, locale);
  return { title: doc.title, description: legalDescription(doc.html, doc.title), noindex: doc.draft };
}
