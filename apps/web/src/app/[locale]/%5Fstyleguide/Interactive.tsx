"use client";

import { Cloud, CloudSun, Droplets, ExternalLink, Share2, Sparkles, Wind } from "lucide-react";
import { useState } from "react";
import { BookmarkButton } from "@/components/story/BookmarkButton";
import { SHARE_ICONS, ShareSheet } from "@/components/story/ShareSheet";
import { SummarySheet } from "@/components/story/SummarySheet";
import { Button, ButtonLink, ExternalButtonLink, IconButton } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { LoadMore } from "@/components/ui/LoadMore";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/Overlay";
import { Segmented } from "@/components/ui/Segmented";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import { ChangeChip, WidgetCard } from "@/components/ui/WidgetCard";
import { EVIDENCE, KEY_POINTS } from "./fixtures/data";

/** Dev-only direction toggle (real RTL is /ar; this flips <html dir> live for quick checks). */
export function DirToggle() {
  const [rtl, setRtl] = useState(false);
  return (
    <Chip
      selected={rtl}
      onClick={() => {
        const next = !rtl;
        setRtl(next);
        document.documentElement.dir = next ? "rtl" : "ltr";
      }}
    >
      RTL preview
    </Chip>
  );
}

export function Controls() {
  const toast = useToast();
  const [chips, setChips] = useState({ a: true, b: false, c: true });
  const [seg, setSeg] = useState<"ozet" | "metin">("ozet");
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  return (
    <div className="flex flex-col gap-8">
      <Row title="Buttons">
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
        <Button variant="breaking">Breaking</Button>
        <Button disabled>Disabled</Button>
        <Button
          loading={loading}
          onClick={() => {
            setLoading(true);
            setTimeout(() => setLoading(false), 1600);
          }}
        >
          Loading
        </Button>
        <Button size="sm">Small</Button>
        <Button size="lg" iconEnd={<ExternalLink aria-hidden className="size-4" />}>
          Siteye git
        </Button>
        <ButtonLink href="/" variant="secondary">
          Link button
        </ButtonLink>
        <ExternalButtonLink href="https://example.com" variant="secondary">
          External
        </ExternalButtonLink>
        <IconButton label="Share" tone="raised">
          <Share2 aria-hidden className="size-5" />
        </IconButton>
        <BookmarkButton saved={saved} onToggle={setSaved} tone="raised" />
      </Row>

      <Row title="Chips">
        <Chip selected={chips.a} onClick={() => setChips((c) => ({ ...c, a: !c.a }))}>
          Lefkoşa
        </Chip>
        <Chip selected={chips.b} onClick={() => setChips((c) => ({ ...c, b: !c.b }))}>
          Girne
        </Chip>
        <Chip variant="follow" selected={chips.c} onClick={() => setChips((c) => ({ ...c, c: !c.c }))}>
          Takip ediliyor
        </Chip>
        <Chip variant="follow">Takip et</Chip>
        <Chip variant="filter" count={12}>
          Spor
        </Chip>
        <Chip disabled>Pasif</Chip>
      </Row>

      <Row title="Segmented + Tabs">
        <Segmented
          label="Görünüm"
          value={seg}
          onChange={setSeg}
          options={[
            { value: "ozet", label: "Özet" },
            { value: "metin", label: "Metin" },
          ]}
        />
        <Tabs defaultValue="a" className="w-full">
          <TabsList>
            <TabsTrigger value="a">Son haberler</TabsTrigger>
            <TabsTrigger value="b">Popüler</TabsTrigger>
            <TabsTrigger value="c">Takip ettiklerim</TabsTrigger>
          </TabsList>
          <TabsContent value="a" className="ada-t-body-sm pt-3 text-text-2">
            En yeni haberler burada listelenir.
          </TabsContent>
          <TabsContent value="b" className="ada-t-body-sm pt-3 text-text-2">
            Son 24 saatin en çok okunanları.
          </TabsContent>
          <TabsContent value="c" className="ada-t-body-sm pt-3 text-text-2">
            Takip ettiğiniz kaynak ve konular.
          </TabsContent>
        </Tabs>
      </Row>

      <Row title="Overlays + Toast">
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="secondary">Dialog</Button>
          </DialogTrigger>
          <DialogContent modal title="Haberi kaldır" description="Bu işlem geri alınamaz.">
            <div className="flex justify-end gap-2 pt-3">
              <Button variant="ghost">Vazgeç</Button>
              <Button variant="danger">Kaldır</Button>
            </div>
          </DialogContent>
        </Dialog>
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="secondary">Sheet</Button>
          </DialogTrigger>
          <DialogContent title="Filtreler" description="Bölge ve konuya göre daraltın.">
            <div className="flex flex-wrap gap-2 pt-3">
              <Chip selected>Lefkoşa</Chip>
              <Chip>Girne</Chip>
              <Chip>Gazimağusa</Chip>
              <Chip>Güzelyurt</Chip>
            </div>
          </DialogContent>
        </Dialog>
        <SummarySheet
          trigger={
            <Button variant="secondary" icon={<Sparkles aria-hidden className="size-4" />}>
              Summary sheet
            </Button>
          }
          title="Lefkoşa'da yeni trafik düzenlemesi"
          sourceCount={5}
          points={KEY_POINTS}
          evidence={EVIDENCE}
          originalHref="https://example.com/haber"
          originalDomain="kibrispostasi.example"
        />
        <ShareSheet
          trigger={
            <Button variant="secondary" icon={<Share2 aria-hidden className="size-4" />}>
              Share sheet
            </Button>
          }
          preview={
            <div className="p-6 text-center font-display text-lg font-bold text-text-2">Kart önizlemesi</div>
          }
          targets={[
            { id: "whatsapp", label: "WhatsApp", icon: SHARE_ICONS.whatsapp, href: "https://wa.me/?text=x" },
            {
              id: "instagram",
              label: "Instagram Hikâye",
              icon: SHARE_ICONS.instagram,
              onSelect: () => toast.show("Paylaşıldı"),
            },
            {
              id: "facebook",
              label: "Facebook",
              icon: SHARE_ICONS.facebook,
              href: "https://facebook.com/sharer",
            },
          ]}
          utilities={[
            {
              id: "copy",
              label: "Bağlantıyı kopyala",
              icon: SHARE_ICONS.copy,
              onSelect: () => toast.show("Bağlantı kopyalandı"),
            },
            { id: "save", label: "Kartı kaydet", icon: SHARE_ICONS.save },
          ]}
        />
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="secondary">Popover</Button>
          </PopoverTrigger>
          <PopoverContent>
            <p className="ada-t-body-sm">Kısa açıklamalar için popover.</p>
          </PopoverContent>
        </Popover>
        <Button
          variant="secondary"
          onClick={() => toast.show("Haber kaydedildi", { actionLabel: "Geri al" })}
        >
          Toast
        </Button>
      </Row>

      <Row title="Widgets">
        <WidgetCard
          title="Hava durumu"
          icon={CloudSun}
          source="MGM"
          checkedAt="14:32"
          className="w-full sm:w-72"
        >
          <div className="flex items-end gap-3">
            <span className="font-display text-[52px] leading-none font-bold">19°</span>
            <span className="ada-t-body-sm pb-1 text-text-2">Parçalı bulutlu</span>
          </div>
          <div className="ada-t-caption mt-3 flex gap-4 text-text-2">
            <span className="inline-flex items-center gap-1">
              <Wind aria-hidden className="size-3.5" />
              12 km/s
            </span>
            <span className="inline-flex items-center gap-1">
              <Droplets aria-hidden className="size-3.5" />
              %64
            </span>
          </div>
        </WidgetCard>
        <WidgetCard
          title="Döviz"
          icon={Cloud}
          source="Örnek Kurum"
          checkedAt="14:30"
          className="w-full sm:w-72"
        >
          <ul className="flex flex-col gap-2">
            {[
              ["USD", "₺43,10", 0.12],
              ["EUR", "₺50,05", -0.31],
              ["GBP", "₺57,40", 0.4],
            ].map(([c, v, ch]) => (
              <li key={String(c)} className="flex items-center justify-between">
                <span className="ada-t-label">{c}</span>
                <span className="ada-t-number">{v}</span>
                <ChangeChip value={Number(ch)} />
              </li>
            ))}
          </ul>
        </WidgetCard>
        <WidgetCard title="Nöbetçi eczane" stale source="KTEB" checkedAt="06:10" className="w-full sm:w-72">
          <p className="ada-t-body-sm">Veri 8 saatten eski. Güncel liste için eczane odasına danışın.</p>
        </WidgetCard>
        <WidgetCard title="Namaz vakitleri" loading className="w-full sm:w-72" />
      </Row>

      <Row title="Load more">
        <LoadMore nextHref="/?page=2" onLoadMore={() => toast.show("Yükleniyor…")} />
        <LoadMore end endHref="/arsiv" />
      </Row>
    </div>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="ada-t-overline mb-3 text-text-3">{title}</h3>
      <div className="flex flex-wrap items-start gap-3">{children}</div>
    </div>
  );
}
