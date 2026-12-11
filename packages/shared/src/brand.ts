/** Single source of truth for the product brand. Never hard-code the name in UI strings. */
export const brand = {
  name: "Ada",
  tagline_tr: "Adanın nabzı, cebinde.",
  tagline_en: "The island's pulse, in your pocket.",
  domain: "adahaber.example",
  /** Expo slug / EAS project slug. Changed by `pnpm rename-brand --slug`. */
  slug: "ada-kktc",
  /** iOS bundle id / Android package. PLACEHOLDER until the owner registers real store ids. */
  bundleId: "app.adakktc.mobile",
  socials: {
    instagram: "https://instagram.com/adahaber.example",
    facebook: "https://facebook.com/adahaber.example",
    whatsapp: "https://wa.me/00000000000",
    x: "https://x.com/adahaber_example",
  },
} as const;

export type Brand = typeof brand;
