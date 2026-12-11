import { describe, expect, it } from "vitest";
import { pickDisplayTitle, titleQuality } from "../../src/modules/feed/headline";

const H = 3_600_000;
const iso = (base: string, plusH: number) => new Date(Date.parse(base) + plusH * H).toISOString();
const T0 = "2026-12-01T10:00:00.000Z";

describe("titleQuality", () => {
  it("scores clickbait, site suffixes, shouting and cut-offs low", () => {
    expect(titleQuality("Beşiktaş Galatasaray Maçı Canlı İzle | TOD Yayın")).toBeLessThan(0.5);
    expect(titleQuality("SON DAKİKA ÖNEMLİ GELİŞME YAŞANDI ŞİMDİ AÇIKLANDI")).toBeLessThan(0.6);
    expect(titleQuality("Bu haberin başlığı bir şeyin ortasında kesil…")).toBeLessThan(0.6);
    expect(titleQuality("Kısa")).toBe(0);
  });
  it("accepts a normal Turkish headline", () => {
    expect(titleQuality("Gaziantep FK tarihinin en başarısız sezonunu geçiriyor")).toBe(1);
  });
});

describe("pickDisplayTitle", () => {
  const base = {
    leadLang: "tr",
    leadPublishedAt: T0,
    lastPublishedAt: iso(T0, 1),
    locale: "tr",
  };
  it("keeps the lead title for a fresh story", () => {
    const t = pickDisplayTitle({
      ...base,
      leadTitle: "EURO 2028 kura çekimi bu akşam yapılacak",
      members: [
        { title: "EURO 2028 kura çekimi bu akşam yapılacak", lang: "tr", published_at: T0, weight: 0.5 },
        {
          title: "Kura çekimi için geri sayım başladı bugün",
          lang: "tr",
          published_at: iso(T0, 1),
          weight: 0.5,
        },
      ],
    });
    expect(t).toBe("EURO 2028 kura çekimi bu akşam yapılacak");
  });
  it("moves to the freshest title when the story kept growing (the EURO draw)", () => {
    const t = pickDisplayTitle({
      ...base,
      lastPublishedAt: iso(T0, 9),
      leadTitle: "EURO 2028 kura çekimi bu akşam belli olacak",
      members: [
        { title: "EURO 2028 kura çekimi bu akşam belli olacak", lang: "tr", published_at: T0, weight: 0.6 },
        {
          title: "EURO 2028 kura çekimi yapıldı: Türkiye'nin rakipleri belli oldu",
          lang: "tr",
          published_at: iso(T0, 9),
          weight: 0.5,
        },
        {
          title: "Kura çekimi sonrası Türkiye grubu değerlendirildi",
          lang: "tr",
          published_at: iso(T0, 8),
          weight: 0.4,
        },
      ],
    });
    expect(t).toBe("EURO 2028 kura çekimi yapıldı: Türkiye'nin rakipleri belli oldu");
  });
  it("does not pick a clickbait title just because it is the newest", () => {
    const t = pickDisplayTitle({
      ...base,
      lastPublishedAt: iso(T0, 9),
      leadTitle: "Hükümet yeni ekonomi paketini açıkladı",
      members: [
        { title: "Hükümet yeni ekonomi paketini açıkladı", lang: "tr", published_at: T0, weight: 0.6 },
        {
          title: "Ekonomi Paketi Canlı İzle | Haber TV Yayın",
          lang: "tr",
          published_at: iso(T0, 9),
          weight: 0.9,
        },
        {
          title: "Ekonomi paketinde vergi düzenlemesi detayları belli oldu",
          lang: "tr",
          published_at: iso(T0, 8),
          weight: 0.5,
        },
      ],
    });
    expect(t).toBe("Ekonomi paketinde vergi düzenlemesi detayları belli oldu");
  });
  it("shows a Turkish member title on the Turkish page instead of an English lead", () => {
    const t = pickDisplayTitle({
      ...base,
      leadLang: "en",
      leadTitle: "Warren Buffett, legendary investor and former Berkshire Hathaway CEO, dies at 96",
      members: [
        {
          title: "Warren Buffett, legendary investor and former Berkshire Hathaway CEO, dies at 96",
          lang: "en",
          published_at: T0,
          weight: 0.6,
        },
        {
          title: "Efsanevi yatırımcı Warren Buffett 96 yaşında hayatını kaybetti",
          lang: "tr",
          published_at: iso(T0, 1),
          weight: 0.5,
        },
      ],
    });
    expect(t).toBe("Efsanevi yatırımcı Warren Buffett 96 yaşında hayatını kaybetti");
  });
  it("keeps the English lead when no member is Turkish", () => {
    const lead = "Warren Buffett, legendary investor and former Berkshire Hathaway CEO, dies at 96";
    const t = pickDisplayTitle({
      ...base,
      leadLang: "en",
      leadTitle: lead,
      members: [{ title: lead, lang: "en", published_at: T0, weight: 0.6 }],
    });
    expect(t).toBe(lead);
  });
  it("English pages keep English leads", () => {
    const lead = "Warren Buffett, legendary investor and former Berkshire Hathaway CEO, dies at 96";
    expect(pickDisplayTitle({ ...base, locale: "en", leadLang: "en", leadTitle: lead, members: [] })).toBe(
      lead,
    );
  });
  it("is deterministic regardless of member order", () => {
    const members = [
      {
        title: "Birinci başlık için yeterince uzun bir örnek",
        lang: "tr",
        published_at: iso(T0, 9),
        weight: 0.5,
      },
      {
        title: "İkinci başlık için yeterince uzun bir örnek",
        lang: "tr",
        published_at: iso(T0, 9),
        weight: 0.5,
      },
    ];
    const args = {
      ...base,
      lastPublishedAt: iso(T0, 9),
      leadTitle: "Eski başlık burada duruyor ama bayat",
      members,
    };
    expect(pickDisplayTitle(args)).toBe(pickDisplayTitle({ ...args, members: [...members].reverse() }));
  });
});
