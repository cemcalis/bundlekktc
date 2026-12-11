import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";

/** Simple titled page (crumbs + h1 + lead) used by the personal, legal and form pages. */
export async function PlainPage({
  title,
  lead,
  path,
  children,
  wide = false,
}: {
  title: string;
  lead?: string;
  path: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const nav = await getTranslations("Shell.nav");
  return (
    <div className="ada-container flex flex-col gap-6 py-6 md:py-10">
      <Breadcrumbs
        items={[
          { name: nav("home"), path: "/" },
          { name: title, path },
        ]}
      />
      <header className={`flex flex-col gap-2 ${wide ? "" : "max-w-[68ch]"}`}>
        <h1 className="ada-t-h1 text-balance">{title}</h1>
        {lead ? <p className="ada-t-body-lg text-text-2">{lead}</p> : null}
      </header>
      {children}
    </div>
  );
}
