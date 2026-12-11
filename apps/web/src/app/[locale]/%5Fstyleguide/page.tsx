import { colors } from "@ada/tokens";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import type { ReactNode } from "react";
import { ArticleCard } from "@/components/story/ArticleCard";
import { BookmarkButton } from "@/components/story/BookmarkButton";
import { CoverageComparison } from "@/components/story/CoverageComparison";
import { Headline } from "@/components/story/Headline";
import { KeyPoints } from "@/components/story/KeyPoints";
import { StoryCard } from "@/components/story/StoryCard";
import { Timeline } from "@/components/story/Timeline";
import { AiLabel } from "@/components/ui/AiLabel";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { CategoryArt } from "@/components/ui/CategoryArt";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { Pagination } from "@/components/ui/Pagination";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { FeedSkeleton, StoryCardSkeleton } from "@/components/ui/Skeleton";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { ApiDownState, Banner, EmptyState, ErrorState, OfflineState } from "@/components/ui/States";
import { asLocale } from "@/features/common/locale";
import { routing } from "@/i18n/routing";
import { CATEGORY_SLUG_LIST } from "@/lib/categories";
import {
  ARTICLE,
  COVERAGE,
  EVIDENCE,
  fixtureImage,
  KEY_POINTS,
  NOW,
  SOURCES,
  STORIES,
  TIMELINE,
} from "./fixtures/data";
import { Controls, DirToggle } from "./Interactive";

export const metadata = { title: "Styleguide", robots: { index: false, follow: false } };

const TYPE_ROLES = [
  ["display", "Adanın nabzı, cebinde."],
  ["h1", "Lefkoşa'da yeni trafik düzenlemesi"],
  ["h2", "Gündemden öne çıkanlar"],
  ["h3", "Haberin özeti"],
  ["card-hero", "Turizm gelirleri rekor kırdı"],
  ["card-title", "Meclis'te bütçe görüşmeleri tamamlanıyor"],
  ["card-compact", "Akaryakıt fiyatlarına yeni zam geldi"],
  ["lead", "Belediye, şehir merkezindeki yoğunluğu azaltmak için kademeli bir plan açıkladı."],
  ["body-lg", "İstanbul'dan gelen uçak İçel'de indi; öğle yemeği için Çağlayan'a gidildi."],
  ["body", "Varsayılan gövde metni: ığüşiöç İĞÜŞİÖÇ ₺1.234,56."],
  ["body-sm", "İkincil metin ve açıklamalar için kullanılır."],
  ["label", "Buton ve sekme etiketi"],
  ["label-sm", "Çip ve meta etiketi"],
  ["caption", "Görsel: Kıbrıs Postası"],
  ["overline", "Gündem"],
  ["number", "₺43,10 ▲ 0,12%"],
] as const;

const SWATCHES = [
  "bg",
  "bgSunken",
  "surface",
  "border",
  "text1",
  "text2",
  "text3",
  "brand",
  "brandSoft",
  "accent",
  "breaking",
  "success",
  "warning",
  "info",
] as const;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-40 border-t border-border py-10 first:border-t-0">
      <h2 className="ada-t-h2 mb-6">{title}</h2>
      {children}
    </section>
  );
}

export default async function StyleguidePage({ params }: PageProps<"/[locale]">) {
  // Dev-only: production returns 404 unless explicitly enabled for QA (ADA_STYLEGUIDE=1).
  if (process.env.NODE_ENV === "production" && process.env.ADA_STYLEGUIDE !== "1") notFound();
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(asLocale(locale));
  const S = STORIES;
  const sw = colors.light as Record<string, string>;

  return (
    <div className="ada-container py-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="ada-t-overline text-text-3">Living styleguide · dev only</p>
          <h1 className="ada-t-h1">Design system</h1>
          <p className="ada-t-body-sm mt-1 text-text-2">
            Locale: <code>{locale}</code>. Theme and language controls are in the header; RTL: open /ar or use
            the toggle.
          </p>
        </div>
        <DirToggle />
      </header>

      <Section id="type" title="Typography">
        <div className="grid gap-x-10 gap-y-3 md:grid-cols-2">
          {TYPE_ROLES.map(([role, sample]) => (
            <div key={role} className="border-b border-border pb-3">
              <p className="ada-t-caption mb-1 text-text-3">.ada-t-{role}</p>
              <p className={`ada-t-${role}`}>{sample}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section id="color" title="Colour tokens">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {SWATCHES.map((k) => (
            <li key={k} className="overflow-hidden rounded-md ada-card">
              <div
                className="h-12"
                style={{
                  background: `var(--ada-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`).replace(/(\d)/, "-$1")})`,
                }}
              />
              <p className="ada-t-caption px-2 py-1.5">{k}</p>
            </li>
          ))}
        </ul>
        <ul className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-8">
          {CATEGORY_SLUG_LIST.map((c) => (
            <li key={c} className="overflow-hidden rounded-md border border-border">
              <div className="aspect-[16/10]">
                <CategoryArt category={c} />
              </div>
              <p className="ada-t-caption px-2 py-1.5">{c}</p>
            </li>
          ))}
        </ul>
        <p className="ada-t-caption mt-3 text-text-3">
          Source of truth: @ada/tokens ({Object.keys(sw).length} semantic colours per theme).
        </p>
      </Section>

      <Section id="cards" title="Story cards">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
          <StoryCard
            story={S.hero}
            variant="hero"
            locale={locale}
            now={NOW}
            priority
            actions={<BookmarkButton tone="overlay" />}
          />
          <div className="rounded-lg ada-card px-4 py-1 shadow-e1">
            <p className="ada-t-overline pt-3 text-text-3">Compact</p>
            <div className="divide-y divide-border">
              {[S.compact1, S.compact2, S.compact3].map((s) => (
                <StoryCard
                  key={s.id}
                  story={s}
                  variant="compact"
                  locale={locale}
                  now={NOW}
                  actions={<BookmarkButton />}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="mt-6">
          <StoryCard story={S.breaking} variant="breaking" locale={locale} now={NOW} />
        </div>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <StoryCard
            story={S.standard}
            locale={locale}
            now={NOW}
            actions={<BookmarkButton tone="overlay" saved />}
          />
          <StoryCard story={S.noImage} locale={locale} now={NOW} />
          <StoryCard story={S.sensitive} locale={locale} now={NOW} />
          <StoryCard story={S.spor} locale={locale} now={NOW} />
          <StoryCard story={S.tech} locale={locale} now={NOW} />
          <StoryCard
            story={S.magazin}
            variant="sponsored"
            advertiser="Örnek Reklam"
            locale={locale}
            now={NOW}
          />
        </div>
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="rounded-lg ada-card px-4 py-1 shadow-e1">
            <p className="ada-t-overline pt-3 text-text-3">Popüler (list-row)</p>
            <div className="divide-y divide-border">
              {[S.dunya, S.standard, S.spor].map((s, i) => (
                <StoryCard key={s.id} story={s} variant="list-row" rank={i + 1} locale={locale} now={NOW} />
              ))}
            </div>
          </div>
          <ArticleCard article={ARTICLE} locale={locale} now={NOW} />
        </div>
        <div className="mt-6 max-w-lg rounded-lg ada-card px-4 py-1 shadow-e1">
          <ArticleCard article={ARTICLE} variant="compact" locale={locale} now={NOW} />
        </div>
      </Section>

      <Section id="story-parts" title="Headline, AI, evidence, coverage, timeline">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
          <div className="flex flex-col gap-6">
            <div>
              <Headline headline={S.hero.headline} as="h2" className="ada-t-h1" toggle="segmented" />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <AiLabel />
              <AiLabel kind="headline" />
              <AiLabel compact label="AI çevirisi" />
              <SourceBadge source={SOURCES[0] as never} />
              <SourceBadge source={SOURCES[1] as never} size="lg" />
              <RelativeTime iso={ARTICLE.publishedAt} locale={locale} now={NOW} className="ada-t-caption" />
            </div>
            <KeyPoints points={KEY_POINTS} evidence={EVIDENCE} />
            <Breadcrumbs
              items={[
                { name: "Ana sayfa", path: "/" },
                { name: "Gündem", path: "/gundem" },
                { name: "Lefkoşa'da yeni trafik düzenlemesi", path: "/haber/x" },
              ]}
            />
          </div>
          <div className="flex flex-col gap-8">
            <CoverageComparison rows={COVERAGE} locale={locale} now={NOW} />
            <Timeline items={TIMELINE} locale={locale} updatedAt="15:07" />
          </div>
        </div>
        <div className="mt-8 grid max-w-3xl grid-cols-3 gap-4">
          <div className="overflow-hidden rounded-lg">
            <ImageWithFallback image={fixtureImage("sea", "Deniz")} category="gundem" />
          </div>
          <div className="overflow-hidden rounded-lg">
            <ImageWithFallback
              image={{ ...fixtureImage("sea", "Bozuk"), src: "/does-not-exist.jpg" }}
              category="spor"
            />
          </div>
          <div className="overflow-hidden rounded-lg">
            <ImageWithFallback image={null} category="ekonomi" />
          </div>
        </div>
      </Section>

      <Section id="controls" title="Controls, overlays, widgets">
        <Controls />
      </Section>

      <Section id="states" title="States">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-lg ada-card">
            <EmptyState compact />
          </div>
          <div className="rounded-lg ada-card">
            <ErrorState compact />
          </div>
          <div className="rounded-lg ada-card">
            <ApiDownState compact />
          </div>
          <div className="rounded-lg ada-card">
            <OfflineState compact />
          </div>
        </div>
        <div className="mt-6 flex flex-col gap-3">
          <Banner tone="info">Seçim dönemi: bu haberler yalnızca resmî kaynaklardan özetlenir.</Banner>
          <Banner tone="warning">Çevrimdışısınız. Son güncelleme: 14:32</Banner>
          <Banner tone="error">Haber yüklenemedi.</Banner>
          <Banner tone="success">Tercihleriniz kaydedildi.</Banner>
        </div>
        <div className="mt-8 grid gap-6 md:grid-cols-[1.2fr_1fr]">
          <StoryCardSkeleton variant="hero" />
          <div>
            <StoryCardSkeleton variant="compact" />
            <StoryCardSkeleton variant="list-row" />
            <StoryCardSkeleton variant="compact" />
          </div>
        </div>
        <FeedSkeleton count={3} className="mt-6" />
      </Section>

      <Section id="pagination" title="Pagination">
        <Pagination
          page={4}
          pageCount={12}
          hrefFor={(n) => (n === 1 ? "/_styleguide" : `/_styleguide?page=${n}`)}
        />
      </Section>

      <Section id="glyphs" title="Türkçe glif kanıtı">
        <p className="font-display text-3xl leading-snug font-bold">
          Pijamalı hasta yağız şoföre çabucak güvendi. İĞÜŞÖÇ ığüşöç ₺ â î û ’ “ ” – …
        </p>
        <p className="mt-3 text-xl">
          Pijamalı hasta yağız şoföre çabucak güvendi. İĞÜŞÖÇ ığüşöç ₺ â î û ’ “ ” – …
        </p>
      </Section>
    </div>
  );
}
