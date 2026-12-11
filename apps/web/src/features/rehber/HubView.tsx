import { pickName } from "@ada/shared";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CloudSun,
  Coins,
  type LucideIcon,
  MapPin,
  MessageCircleQuestion,
  Moon,
  Newspaper,
  Phone,
  Plane,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { formatClock } from "@/lib/format";
import { asLocale } from "../common/locale";
import { GuideFrame } from "./Frame";
import { HubDistrictHint } from "./HubDistrictHint";
import {
  districtLabel,
  loadEmergency,
  loadFx,
  loadGold,
  loadHolidays,
  loadPharmacies,
  loadPrayer,
  loadWeather,
  longDate,
  nf,
  titleCaseName,
  todayIso,
} from "./loaders";

const telHref = (s: string) => `tel:${s.replace(/[^\d+]/g, "")}`;

/** Answer tile: the title is the (stretched) link to the full guide; inner actions sit above it. */
function Tile({
  href,
  icon: Icon,
  title,
  answer,
  detail,
  compact = false,
  children,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  answer?: string;
  detail?: string;
  /** Two small tiles share a phone row; the rest span it. */
  compact?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li
      className={`ada-lift relative flex flex-col gap-3 rounded-lg ada-card p-4 shadow-e1 sm:p-5 ${compact ? "" : "col-span-2 sm:col-span-1"}`}
    >
      <h2 className="ada-t-label flex items-start gap-2.5 text-text-2">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-pill bg-brand-soft text-brand-soft-text">
          <Icon aria-hidden className="size-[1.125rem]" />
        </span>
        <Link href={href} className="self-center after:absolute after:inset-0 after:rounded-lg">
          {title}
        </Link>
      </h2>
      {answer ? (
        <p className="font-display text-[1.75rem] leading-tight font-bold text-text-1">{answer}</p>
      ) : null}
      {detail ? <p className="ada-t-body text-text-2">{detail}</p> : null}
      {children}
    </li>
  );
}

export async function RehberHub({ locale }: { locale: string }) {
  const lc = asLocale(locale);
  const t = await getTranslations({ locale: lc, namespace: "Rest.rehber" });
  const pn = await getTranslations({ locale: lc, namespace: "Pages.prayer" });
  const d = "lefkosa";
  const district = districtLabel(d, locale);
  const [w, fx, gold, prayer, ph, hol, em] = await Promise.all([
    loadWeather(d, locale),
    loadFx(locale),
    loadGold(locale),
    loadPrayer(d, locale),
    loadPharmacies(d, locale),
    loadHolidays(locale),
    loadEmergency(locale),
  ]);
  const today = todayIso();
  const nextHol = hol.ok ? hol.data.items.find((h) => (h.endDate ?? h.date) >= today) : undefined;
  const rate = (code: string) => (fx.ok ? fx.data.rates.find((r) => r.code === code) : undefined);
  const usd = rate("USD");
  const eur = rate("EUR");
  const gram = gold.ok ? gold.data.items.find((i) => i.kind === "gram") : undefined;
  const ambulance = em.ok ? em.data.items.find((i) => i.key === "emergency") : undefined;
  const fetched = [w, fx, prayer]
    .flatMap((x) => (x.ok ? [x.data.fetchedAt] : []))
    .sort()
    .at(-1);
  const pharmacies = ph.ok ? ph.data.items.slice(0, 2) : [];
  const money = [
    usd ? { label: t("hub.usd"), value: nf(usd.mid, locale) } : null,
    eur ? { label: t("hub.eur"), value: nf(eur.mid, locale) } : null,
    gram?.sell ? { label: t("hub.gold"), value: nf(gram.sell, locale, 0) } : null,
  ].filter((x): x is { label: string; value: string } => x !== null);
  return (
    <GuideFrame
      locale={locale}
      current="weather"
      path="/rehber"
      title={t("hubTitle")}
      intro={t("lead")}
      daily={longDate(today, locale)}
      fetchedAt={fetched}
      hideRelated
    >
      {/* the question most readers come with: which pharmacy is open today, with a call button */}
      <section aria-labelledby="hub-pharmacy" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="hub-pharmacy" className="ada-t-h2">
            {t("hub.pharmacyTitle", { district })}
          </h2>
          <Link
            href="/rehber/nobetci-eczane"
            className="ada-t-label inline-flex min-h-11 items-center gap-1.5 text-brand-soft-text underline-offset-4 hover:underline"
          >
            {ph.ok ? t("hub.allPharmacies", { count: ph.data.items.length }) : t("openGuide")}
            <ArrowRight aria-hidden className="size-4 rtl:-scale-x-100" />
          </Link>
        </div>
        <HubDistrictHint />
        {pharmacies.length > 0 ? (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pharmacies.map((x) => (
              <li
                key={`${x.name}-${x.address}`}
                className="flex flex-col gap-3 rounded-lg ada-card p-5 shadow-e1"
              >
                <div className="flex flex-col gap-1">
                  <h3 className="ada-t-h3">{titleCaseName(x.name, locale)}</h3>
                  <p className="ada-t-body flex items-start gap-2 text-text-2">
                    <MapPin aria-hidden className="mt-1 size-4 shrink-0" />
                    {x.address}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {x.phone ? (
                    <a
                      href={telHref(x.phone)}
                      className="ada-press inline-flex min-h-12 items-center gap-2 rounded-pill bg-brand px-5 text-[1.0625rem] font-bold text-brand-contrast"
                    >
                      <Phone aria-hidden className="size-5" />
                      {t("hub.call")} {x.phone}
                    </a>
                  ) : null}
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${x.name} ${x.address}`)}`}
                    target="_blank"
                    rel="noopener nofollow"
                    className="ada-press inline-flex min-h-12 items-center rounded-pill border border-border-strong px-5 font-semibold text-text-1 hover:bg-bg-sunken"
                  >
                    {t("hub.directions")}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ada-t-body text-text-2">
            {ph.ok ? t("pharmacies.summaryNone", { district }) : t("noData")}
          </p>
        )}
      </section>

      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <Tile
          href="/rehber/hava-durumu"
          icon={CloudSun}
          compact
          title={t("hub.weatherNow", { district })}
          answer={w.ok ? `${Math.round(w.data.current.tempC)}°` : undefined}
          detail={w.ok ? w.data.current.conditionLabel : t("openGuide")}
        />
        <Tile
          href="/rehber/namaz-vakitleri"
          icon={Moon}
          compact
          title={t("hub.nextPrayer")}
          answer={prayer.ok && prayer.data.next ? formatClock(prayer.data.next.at, locale) : undefined}
          detail={prayer.ok && prayer.data.next ? pn(prayer.data.next.name) : t("openGuide")}
        />
        <Tile href="/rehber/doviz-altin" icon={Coins} title={t("cards.fx")}>
          {money.length > 0 ? (
            <dl className="flex flex-col gap-1.5">
              {money.map((m) => (
                <div key={m.label} className="flex items-baseline justify-between gap-3">
                  <dt className="ada-t-body text-text-2">{m.label}</dt>
                  <dd className="ada-t-number-lg tabular-nums">{m.value} ₺</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="ada-t-body text-text-2">{t("openGuide")}</p>
          )}
        </Tile>
        <Tile
          href="/rehber/resmi-tatiller"
          icon={CalendarDays}
          title={t("cards.holidays")}
          answer={nextHol ? longDate(nextHol.date, locale) : undefined}
          detail={nextHol ? (pickName(locale, { tr: nextHol.nameTr, en: nextHol.nameEn })) : t("openGuide")}
        />
        <Tile href="/rehber/acil-numaralar" icon={AlertTriangle} title={t("cards.emergency")}>
          {ambulance ? (
            <a
              href={telHref(ambulance.number)}
              className="ada-press relative z-10 inline-flex min-h-12 w-fit items-center gap-2 rounded-pill bg-breaking px-5 text-[1.0625rem] font-bold text-on-breaking"
            >
              <Phone aria-hidden className="size-5" />
              {pickName(locale, { tr: ambulance.nameTr, en: ambulance.nameEn })} {ambulance.number}
            </a>
          ) : (
            <p className="ada-t-body text-text-2">{t("openGuide")}</p>
          )}
        </Tile>
        <Tile
          href="/rehber/kesintiler-ulasim"
          icon={Plane}
          title={t("cards.outages")}
          detail={t("openGuide")}
        />
        <Tile href="/ozet" icon={Newspaper} title={t("digestTitle")} detail={t("digestText")} />
        <Tile
          href="/haberlere-sor"
          icon={MessageCircleQuestion}
          title={t("askTitle")}
          detail={t("askText")}
        />
      </ul>
    </GuideFrame>
  );
}
