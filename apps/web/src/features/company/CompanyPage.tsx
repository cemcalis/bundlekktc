import { brand } from "@ada/shared";
import { getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Link } from "@/i18n/navigation";

type Kind = "about" | "contact" | "advertise";
const SECTIONS = {
  about: ["s1", "s2", "s3", "s4"],
  advertise: ["brands", "publishers", "readers"],
  contact: [],
} as const;

const link = "ada-t-label inline-flex min-h-11 items-center text-brand underline-offset-4 hover:underline";

/** Addresses come from env (never hard-coded); a visible TASLAK note stays until the operator sets them. */
function Email({ value, missing }: { value?: string; missing: string }) {
  return value ? (
    <a href={`mailto:${value}`} className={link}>
      {value}
    </a>
  ) : (
    <span className="ada-t-body-sm text-text-3">{missing}</span>
  );
}

/** Hakkımızda / İletişim / Reklam: static, server-rendered, indexable company pages (BRIEF §5 legal set). */
export async function CompanyPage({ kind }: { kind: Kind }) {
  const t = await getTranslations(`Company.${kind}` as "Company.about");
  const nav = await getTranslations("Shell.nav");
  const raw = t as unknown as (k: string, v?: Record<string, string>) => string;
  const path = `/${kind === "about" ? "hakkimizda" : kind === "contact" ? "iletisim" : "reklam"}`;
  const title = raw("title");
  const generalEmail = process.env.ADA_CONTACT_EMAIL || process.env.NEXT_PUBLIC_CONTACT_EMAIL || undefined;
  const adsEmail = process.env.ADA_ADS_EMAIL || process.env.NEXT_PUBLIC_ADS_EMAIL || generalEmail;
  const privacyEmail = process.env.ADA_PRIVACY_EMAIL || process.env.NEXT_PUBLIC_PRIVACY_EMAIL || generalEmail;
  const missing = raw("emailMissing");
  return (
    <div className="ada-container flex flex-col gap-6 py-4 md:py-6">
      <Breadcrumbs
        items={[
          { name: nav("home"), path: "/" },
          { name: title, path },
        ]}
      />
      <article className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
        <header className="flex flex-col gap-3">
          <h1 className="ada-t-h1 text-balance">{title}</h1>
          <p className="ada-t-lead text-text-2">{raw("lead", { brand: brand.name })}</p>
        </header>

        {SECTIONS[kind].map((s) => (
          <section key={s} aria-labelledby={`c-${s}`} className="flex flex-col gap-2">
            <h2 id={`c-${s}`} className="ada-t-h2">
              {raw(`${s}.h`)}
            </h2>
            <p className="ada-t-body-lg text-text-2">{raw(`${s}.p`)}</p>
          </section>
        ))}

        {kind === "about" ? (
          <nav aria-label={title} className="flex flex-wrap gap-x-5">
            <Link href="/iletisim" className={link}>
              {raw("contact")}
            </Link>
            <Link href="/duzeltmeler" className={link}>
              {raw("corrections")}
            </Link>
            <Link href="/kunye" className={link}>
              {raw("imprint")}
            </Link>
          </nav>
        ) : null}

        {kind === "advertise" ? (
          <div className="flex flex-col gap-2">
            <h2 className="ada-t-h3">{raw("contact")}</h2>
            <Email value={adsEmail} missing={missing} />
            <Link href="/yayinci-basvuru" className={link}>
              {raw("apply")}
            </Link>
          </div>
        ) : null}

        {kind === "contact" ? (
          <>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {(
                [
                  ["general", generalEmail],
                  ["ads", adsEmail],
                  ["privacy", privacyEmail],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex flex-col gap-1 rounded-lg ada-card p-4">
                  <dt className="ada-t-label text-text-1">{raw(k)}</dt>
                  <dd>
                    <Email value={v} missing={missing} />
                  </dd>
                </div>
              ))}
            </dl>
            <section aria-labelledby="c-topics" className="flex flex-col gap-3">
              <h2 id="c-topics" className="ada-t-h2">
                {raw("topics")}
              </h2>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(
                  [
                    ["t1", "/yayinci-basvuru"],
                    ["t2", "/icerik-kaldirma-ve-telif"],
                    ["t3", "/duzeltmeler"],
                    ["t4", "/ayarlar"],
                  ] as const
                ).map(([k, href]) => (
                  <li key={k} className="flex flex-col gap-1 rounded-lg ada-card p-4">
                    <span className="ada-t-label">{raw(`${k}.h`)}</span>
                    <span className="ada-t-body-sm text-text-2">{raw(`${k}.p`)}</span>
                    <Link href={href} className={link}>
                      {raw(`${k}.a`)}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="c-social" className="flex flex-col gap-2">
              <h2 id="c-social" className="ada-t-h3">
                {raw("social")}
              </h2>
              <ul className="flex flex-wrap gap-x-5">
                {(["instagram", "facebook", "x"] as const).map((k) => (
                  <li key={k}>
                    <a href={brand.socials[k]} rel="noopener" target="_blank" className={link}>
                      {k === "x" ? "X" : k[0]?.toUpperCase() + k.slice(1)}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          </>
        ) : null}
      </article>
    </div>
  );
}
