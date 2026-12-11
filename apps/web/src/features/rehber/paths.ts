import { MAIN_DISTRICTS } from "@ada/shared";

/** Indexable web-owned paths (hub, guides, per-district guides, public info pages). */
export const GUIDE_PATHS: string[] = [
  "/rehber",
  "/rehber/hava-durumu",
  "/rehber/doviz-altin",
  "/rehber/namaz-vakitleri",
  "/rehber/nobetci-eczane",
  "/rehber/resmi-tatiller",
  "/rehber/acil-numaralar",
  "/rehber/kesintiler-ulasim",
  ...MAIN_DISTRICTS.filter((d) => d.id !== "lefkosa").flatMap((d) => [
    `/rehber/hava-durumu/${d.id}`,
    `/rehber/namaz-vakitleri/${d.id}`,
    `/rehber/nobetci-eczane/${d.id}`,
  ]),
  "/duzeltmeler",
  "/bot",
  "/yayinci-basvuru",
  // product pages
  "/kisa",
  "/ozet",
  "/icerik-magazasi",
  "/oyunlar",
  "/oyunlar/kelime",
  "/oyunlar/esle",
  "/oyunlar/bilmece",
  // company + legal
  "/hakkimizda",
  "/iletisim",
  "/reklam",
  "/kunye",
  "/gizlilik",
  "/kullanim-kosullari",
  "/cerez-politikasi",
  "/kvkk-aydinlatma",
  "/icerik-kaldirma-ve-telif",
];
