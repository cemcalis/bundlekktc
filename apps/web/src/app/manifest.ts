import { brand } from "@ada/shared";
import type { MetadataRoute } from "next";
import { themeColors } from "@/lib/theme";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: `${brand.name}: ${brand.tagline_tr}`,
    short_name: brand.name,
    description: brand.tagline_tr,
    lang: "tr",
    dir: "auto",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: themeColors.light,
    theme_color: themeColors.light,
    categories: ["news"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Rehber", url: "/rehber", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Günün Özeti", url: "/ozet", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Kaydedilenler", url: "/kaydedilenler", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
