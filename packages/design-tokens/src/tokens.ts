/**
 * Ada design tokens: single source of truth (web CSS, Tailwind v4 @theme, React Native, satori cards).
 * Everything is `as const` so keys and literal hex values are type-checked.
 * src/tokens.css is GENERATED from this file: run `node packages/design-tokens/scripts/build-css.mjs`.
 * Contrast is verified by `node packages/design-tokens/scripts/contrast.mjs` (exits 1 on failure).
 * Identity (round 10): pure white (#FFFFFF) and pure black (#000000) canvases, true-neutral greys (no warm or
 * cool tint), ONE accent (Akdeniz sea blue, a lighter step in dark). Red is reserved for breaking/destructive.
 */

// ---------------------------------------------------------------- palette (raw ramps, never used directly in UI)
export const palette = {
  sea: {
    50: "#E8F3F6",
    100: "#CCE4EB",
    200: "#9DCAD7",
    300: "#6AAFC1",
    400: "#3F93AB",
    500: "#1F7790",
    600: "#0A5F78",
    700: "#074C61",
    800: "#06394A",
    900: "#0A0A0A", // neutral black step (identity: no navy)
    950: "#000000",
  },
  neutral: {
    0: "#FFFFFF",
    50: "#FAFAFA",
    100: "#F5F5F5",
    200: "#E4E4E4",
    300: "#C9C9C9",
    400: "#A3A3A3",
    500: "#7F7F7F",
    600: "#595959",
    700: "#3D3D3D",
    800: "#1F1F1F",
    900: "#0A0A0A",
    950: "#000000",
  },
  amber: { 300: "#F8C26A", 400: "#F2A541", 500: "#E58A1F", 600: "#C26A12", 700: "#9A510B" },
  terracotta: { 400: "#E07A5A", 500: "#C95F3C", 600: "#A94A2B", 700: "#873A21" },
  olive: { 300: "#B5C47A", 400: "#93A653", 500: "#738A36", 600: "#5A6E27", 700: "#44541D" },
  red: { 400: "#FF6B5E", 500: "#E5392F", 600: "#C4271E", 700: "#9E1B14" },
} as const;

// ---------------------------------------------------------------- semantic colors
const light = {
  bg: "#FFFFFF", // pure white canvas
  bgSunken: "#F5F5F5", // wells, inputs on surface, skeleton base
  surface: "#FFFFFF", // cards, sheets
  surfaceRaised: "#FFFFFF", // popovers, menus (separated by hairline + shadow, not by tint)
  border: "#E4E4E4",
  borderStrong: "#7F7F7F", // inputs, focusable outlines (>= 3:1 on bg for UI components)
  text1: "#000000",
  text2: "#3D3D3D",
  text3: "#595959", // meta text (time, source) >= 4.5:1 on bg, surface and bgSunken
  brand: "#0A5F78", // the one accent: primary actions, links, active tab (7.4:1 on white)
  brandHover: "#074C61",
  brandContrast: "#FFFFFF",
  brandSoft: "#E3F0F4", // tinted backgrounds (selected chip, summary lead)
  brandSoftText: "#07485C",
  accent: "#E58A1F", // sunlit amber, logo swell + tiny highlights only (NOT text)
  accentText: "#8F4B09", // amber-brown readable as text on bg/surface
  accentSoft: "#F5F5F5", // neutral: "AI özeti" label background (no cream)
  breaking: "#C4271E", // RESERVED: SON DAKİKA + alerts + destructive
  onBreaking: "#FFFFFF",
  breakingSoft: "#FDE8E6",
  success: "#1F7A3E",
  successSoft: "#E2F4E8",
  warning: "#8A5A00",
  warningSoft: "#FFF1C2",
  info: "#1D5F94",
  infoSoft: "#E1EDF8",
  focusRing: "#0A5F78", // 2 px ring + 2 px offset; >= 3:1 against bg and surface
  overlay: "rgba(0,0,0,0.5)", // modal scrim
  imageScrim: "rgba(0,0,0,0.72)", // gradient end behind text on photos
  skeletonBase: "#F0F0F0",
  skeletonHighlight: "#FAFAFA",
} as const;

type Semantic = { readonly [K in keyof typeof light]: string };

const dark: Semantic = {
  bg: "#000000", // pure black canvas (OLED)
  bgSunken: "#141414",
  surface: "#0A0A0A", // cards: one step above the canvas so they separate
  surfaceRaised: "#141414",
  border: "#2A2A2A",
  borderStrong: "#858585",
  text1: "#FFFFFF",
  text2: "#C2C2C2",
  text3: "#9E9E9E",
  brand: "#5FC3D6",
  brandHover: "#86D4E3",
  brandContrast: "#000000",
  brandSoft: "#0E2E37",
  brandSoftText: "#A9E2EC",
  accent: "#F2A541",
  accentText: "#F5B65E",
  accentSoft: "#1F1F1F",
  breaking: "#FF6B5E",
  onBreaking: "#000000",
  breakingSoft: "#2E0F0C",
  success: "#6FCB93",
  successSoft: "#0E2A19",
  warning: "#E8B84A",
  warningSoft: "#2B2208",
  info: "#79B8EE",
  infoSoft: "#0F2538",
  focusRing: "#86D4E3",
  overlay: "rgba(0,0,0,0.7)",
  imageScrim: "rgba(0,0,0,0.85)",
  skeletonBase: "#141414",
  skeletonHighlight: "#222222",
};

export const colors = { light: light as Semantic, dark } as const;

// ---------------------------------------------------------------- category colors (8, main nav taxonomy)
// fill + on = solid badge/kicker/fallback art; soft + softText = tinted chip; grad = generative fallback gradient [from, to]
export const categoryIds = [
  "gundem",
  "siyaset",
  "ekonomi",
  "spor",
  "teknoloji",
  "yasam",
  "magazin",
  "dunya",
] as const;
export type CategoryId = (typeof categoryIds)[number];
type CatTone = {
  readonly fill: string;
  readonly on: string;
  readonly soft: string;
  readonly softText: string;
  readonly grad: readonly [string, string];
};

export const categoryColors: {
  readonly light: Record<CategoryId, CatTone>;
  readonly dark: Record<CategoryId, CatTone>;
} = {
  light: {
    gundem: {
      fill: "#1D4E89",
      on: "#FFFFFF",
      soft: "#E1EAF6",
      softText: "#173F70",
      grad: ["#1D4E89", "#2F7BB8"],
    },
    siyaset: {
      fill: "#4A5568",
      on: "#FFFFFF",
      soft: "#E6E8EC",
      softText: "#3A4354",
      grad: ["#3A4354", "#68758C"],
    },
    ekonomi: {
      fill: "#55701D",
      on: "#FFFFFF",
      soft: "#E8EED3",
      softText: "#435A16",
      grad: ["#44581A", "#7E9A33"],
    },
    spor: {
      fill: "#B4491F",
      on: "#FFFFFF",
      soft: "#FADFD2",
      softText: "#8E3716",
      grad: ["#9A3D18", "#DD7A3E"],
    },
    teknoloji: {
      fill: "#4F46B5",
      on: "#FFFFFF",
      soft: "#E5E3F7",
      softText: "#3E3792",
      grad: ["#3F3896", "#7A70DA"],
    },
    yasam: {
      fill: "#0B7A6C",
      on: "#FFFFFF",
      soft: "#D8F0EB",
      softText: "#095F54",
      grad: ["#09675B", "#2DAE9C"],
    },
    magazin: {
      fill: "#B03A66",
      on: "#FFFFFF",
      soft: "#F9E0E9",
      softText: "#8C2D51",
      grad: ["#912C52", "#D96A93"],
    },
    dunya: {
      fill: "#3A3A3A",
      on: "#FFFFFF",
      soft: "#EDEDED",
      softText: "#2B2B2B",
      grad: ["#1F1F1F", "#5E5E5E"],
    },
  },
  dark: {
    gundem: {
      fill: "#7DAEE8",
      on: "#06182E",
      soft: "#14293F",
      softText: "#A9C8F0",
      grad: ["#0F2B4D", "#2B6AA3"],
    },
    siyaset: {
      fill: "#A5B0C4",
      on: "#12161F",
      soft: "#222936",
      softText: "#C3CBDA",
      grad: ["#1E2531", "#55627A"],
    },
    ekonomi: {
      fill: "#A8C264",
      on: "#17210A",
      soft: "#222D10",
      softText: "#C2D88A",
      grad: ["#202B0E", "#6C8A2C"],
    },
    spor: {
      fill: "#F0976A",
      on: "#2C1005",
      soft: "#3A1D10",
      softText: "#F6B792",
      grad: ["#3A160A", "#C46330"],
    },
    teknoloji: {
      fill: "#A9A2F2",
      on: "#16113F",
      soft: "#25214A",
      softText: "#C5C0F7",
      grad: ["#201B52", "#6A5FD0"],
    },
    yasam: {
      fill: "#58CDB9",
      on: "#032A24",
      soft: "#0F3029",
      softText: "#8FE0D1",
      grad: ["#073B33", "#1F9A89"],
    },
    magazin: {
      fill: "#F08DB0",
      on: "#35091B",
      soft: "#3D1527",
      softText: "#F6B4CB",
      grad: ["#4A1129", "#C2507F"],
    },
    dunya: {
      fill: "#C9C9C9",
      on: "#0A0A0A",
      soft: "#1F1F1F",
      softText: "#DADADA",
      grad: ["#141414", "#6B6B6B"],
    },
  },
};

// ---------------------------------------------------------------- spacing: 4 px grid (Tailwind key = value/4)
export const spacing = {
  0: 0,
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  7: 28,
  8: 32,
  10: 40,
  12: 48,
  14: 56,
  16: 64,
  20: 80,
  24: 96,
} as const;

export const radii = { none: 0, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, pill: 999 } as const;

export const breakpoints = { xs: 360, sm: 640, md: 768, lg: 1024, xl: 1280, xxl: 1536 } as const;
export const layout = {
  gutter: { mobile: 16, tablet: 24, desktop: 32 },
  columns: { mobile: 4, tablet: 8, desktop: 12 },
  contentMax: 1200, // feed container
  articleMax: 720, // reading column
  articleWideMax: 960, // hero image may bleed to this width
  sidebar: 320,
  tabBarHeight: 56,
  headerHeight: { mobile: 56, desktop: 72 },
  minTouch: 44,
} as const;

// ---------------------------------------------------------------- typography
export const fontFamilies = {
  display: { web: "'Fraunces', 'Iowan Old Style', 'Palatino Linotype', Georgia, serif", family: "Fraunces" },
  sans: {
    web: "'Manrope', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    family: "Manrope",
  },
} as const;

/** Native font keys (as registered with expo-font `useFonts`; files come from @expo-google-fonts/*). */
export const nativeFonts = {
  display600: "Fraunces_600SemiBold",
  display700: "Fraunces_700Bold",
  sans400: "Manrope_400Regular",
  sans600: "Manrope_600SemiBold",
  sans700: "Manrope_700Bold",
} as const;

export const fontWeights = { regular: 400, semibold: 600, bold: 700 } as const;

type Role = "display" | "sans";
type TypeStyle = {
  readonly role: Role;
  readonly weight: 400 | 600 | 700;
  readonly size: number; // px (web) / pt (native)
  readonly line: number;
  readonly tracking: number; // em
  readonly caps?: boolean; // overline
  readonly tabular?: boolean;
};
const t = (
  role: Role,
  weight: 400 | 600 | 700,
  size: number,
  line: number,
  tracking = 0,
  extra: { caps?: boolean; tabular?: boolean } = {},
): TypeStyle => ({ role, weight, size, line, tracking, ...extra });

/** `web` applies from >= 768 px (tablet+ uses desktop sizes); `mobile` below and in the native app. */
export const type = {
  display: { web: t("display", 700, 56, 60, -0.02), mobile: t("display", 700, 36, 40, -0.015) },
  h1: { web: t("display", 700, 40, 46, -0.015), mobile: t("display", 700, 28, 34, -0.01) },
  h2: { web: t("display", 600, 28, 34, -0.01), mobile: t("display", 600, 22, 28, -0.005) },
  h3: { web: t("display", 600, 22, 28, -0.005), mobile: t("display", 600, 19, 25, 0) },
  cardHero: { web: t("display", 700, 30, 35, -0.012), mobile: t("display", 700, 24, 29, -0.01) },
  cardTitle: { web: t("display", 600, 19, 25, -0.003), mobile: t("display", 600, 17, 22, -0.002) },
  cardCompact: { web: t("display", 600, 16, 21, 0), mobile: t("display", 600, 15, 20, 0) },
  lead: { web: t("sans", 600, 19, 29, 0), mobile: t("sans", 600, 17, 26, 0) },
  bodyLg: { web: t("sans", 400, 18, 30, 0), mobile: t("sans", 400, 17, 27, 0) },
  body: { web: t("sans", 400, 16, 26, 0), mobile: t("sans", 400, 15, 23, 0) },
  bodySm: { web: t("sans", 400, 14, 21, 0), mobile: t("sans", 400, 13, 19, 0) },
  label: { web: t("sans", 600, 14, 18, 0.005), mobile: t("sans", 600, 14, 18, 0.005) },
  labelSm: { web: t("sans", 600, 12, 16, 0.01), mobile: t("sans", 600, 12, 16, 0.01) },
  caption: { web: t("sans", 400, 12, 16, 0.01), mobile: t("sans", 400, 12, 16, 0.01) },
  overline: {
    web: t("sans", 700, 11, 14, 0.09, { caps: true }),
    mobile: t("sans", 700, 11, 14, 0.09, { caps: true }),
  },
  number: {
    web: t("sans", 700, 16, 20, 0, { tabular: true }),
    mobile: t("sans", 700, 15, 20, 0, { tabular: true }),
  },
  numberLg: {
    web: t("sans", 700, 28, 32, -0.01, { tabular: true }),
    mobile: t("sans", 700, 24, 28, -0.01, { tabular: true }),
  },
} as const;
export type TypeRole = keyof typeof type;

// ---------------------------------------------------------------- elevation
// CSS shadow strings; sea-tinted in light, near-black + 1 px top highlight in dark.
export const shadows = {
  light: {
    e0: "none",
    e1: "0 1px 2px rgba(0,0,0,0.06), 0 1px 1px rgba(0,0,0,0.04)",
    e2: "0 2px 6px rgba(0,0,0,0.06), 0 8px 20px -8px rgba(0,0,0,0.12)",
    e3: "0 6px 16px rgba(0,0,0,0.08), 0 18px 40px -12px rgba(0,0,0,0.18)",
    e4: "0 12px 28px rgba(0,0,0,0.12), 0 32px 64px -20px rgba(0,0,0,0.26)",
  },
  dark: {
    e0: "none",
    e1: "0 1px 2px rgba(0,0,0,0.60), inset 0 1px 0 rgba(255,255,255,0.05)",
    e2: "0 2px 8px rgba(0,0,0,0.60), 0 8px 20px -6px rgba(0,0,0,0.70), inset 0 1px 0 rgba(255,255,255,0.06)",
    e3: "0 8px 20px rgba(0,0,0,0.70), 0 18px 40px -10px rgba(0,0,0,0.80), inset 0 1px 0 rgba(255,255,255,0.08)",
    e4: "0 14px 32px rgba(0,0,0,0.80), 0 32px 64px -16px rgba(0,0,0,0.90), inset 0 1px 0 rgba(255,255,255,0.10)",
  },
} as const;

// ---------------------------------------------------------------- glass (liquid-glass surfaces)
type Layer = { readonly rgb: readonly [number, number, number]; readonly a: number };
const L = (r: number, g: number, b: number, a: number): Layer => ({ rgb: [r, g, b], a });
/** CSS `rgba()` for a glass layer. */
export const glassRgba = (l: Layer): string => `rgba(${l.rgb[0]},${l.rgb[1]},${l.rgb[2]},${l.a})`;

/**
 * Glass recipe. Tints are translucent layers over a backdrop blur (+saturation). `solid*` are the opaque
 * fallbacks (no backdrop-filter, prefers-reduced-transparency, prefers-contrast, forced-colors) and the
 * worst-case reference for contrast checks. `onImage` is a dark glass that keeps WHITE text >= 4.5:1 even
 * over a pure-white photo (checked in scripts/contrast.mjs). Text on thin/regular/thick/bar glass uses
 * text1/text2 and is checked against the tint composited over pure white and pure black.
 */
export const glass = {
  blur: { thin: 12, regular: 24, thick: 40 }, // px
  saturate: 1.8,
  light: {
    thin: L(255, 255, 255, 0.6),
    regular: L(255, 255, 255, 0.74),
    thick: L(255, 255, 255, 0.94),
    bar: L(255, 255, 255, 0.84),
    onImage: L(0, 0, 0, 0.58),
    solid: "#FFFFFF",
    solidThick: "#FFFFFF",
    solidBar: "#FFFFFF",
    solidOnImage: "#141414",
    stroke: "rgba(255,255,255,1)", // lit top/left inner edge (shows over photos and tinted areas)
    edge: "rgba(0,0,0,0.10)", // outer hairline: the only edge on a pure-white page
    shade: "rgba(0,0,0,0.12)", // bottom/right inner edge (darker): gives the glass thickness on white
    specular: "rgba(255,255,255,1)",
    shadeMix: "16%", // how much of `shade` the diagonal depth gradient uses (low: no grey cast on pure white)
    shadowSm: "0 1px 1px rgba(0,0,0,0.05), 0 4px 10px -4px rgba(0,0,0,0.14)", // chips, pills, fields
    shadow:
      "0 1px 1px rgba(0,0,0,0.04), 0 8px 20px -8px rgba(0,0,0,0.16), 0 24px 48px -24px rgba(0,0,0,0.18)",
  },
  dark: {
    thin: L(30, 30, 30, 0.66),
    regular: L(26, 26, 26, 0.72),
    thick: L(20, 20, 20, 0.92),
    bar: L(14, 14, 14, 0.82),
    onImage: L(0, 0, 0, 0.58),
    solid: "#141414",
    solidThick: "#141414",
    solidBar: "#0A0A0A",
    solidOnImage: "#0A0A0A",
    stroke: "rgba(255,255,255,0.22)", // lit top/left inner edge
    edge: "rgba(255,255,255,0.10)", // outer hairline: smoke glass is separated from black by a light edge
    shade: "rgba(0,0,0,0.55)",
    specular: "rgba(255,255,255,0.34)",
    shadeMix: "45%",
    shadowSm: "0 1px 1px rgba(0,0,0,0.6), 0 6px 14px -6px rgba(0,0,0,0.8)",
    shadow: "0 1px 1px rgba(0,0,0,0.6), 0 14px 30px -12px rgba(0,0,0,0.8), 0 32px 64px -28px rgba(0,0,0,0.9)",
  },
} as const;

export const zIndex = {
  base: 0,
  sticky: 10,
  header: 20,
  tabBar: 30,
  miniPlayer: 35,
  dropdown: 40,
  sheet: 50,
  modal: 60,
  toast: 70,
  tooltip: 80,
} as const;

// ---------------------------------------------------------------- motion
export const motion = {
  duration: { instant: 90, fast: 140, base: 220, slow: 360, page: 480, shimmer: 1400 },
  easing: {
    standard: [0.2, 0, 0, 1], // default in/out
    decelerate: [0, 0, 0, 1], // entering
    accelerate: [0.3, 0, 1, 1], // exiting
    emphasized: [0.16, 1, 0.3, 1], // sheets, hero transitions (expo-out feel)
  },
  /** react-native-reanimated withSpring configs. */
  spring: {
    press: { damping: 22, stiffness: 420, mass: 0.8 },
    sheet: { damping: 28, stiffness: 320, mass: 1 },
    tab: { damping: 24, stiffness: 380, mass: 0.9 },
    swipe: { damping: 18, stiffness: 240, mass: 1 }, // card throw / snap-back
    pill: { damping: 16, stiffness: 300, mass: 0.9 }, // 'yeni haberler' pill bounce-in
  },
  press: { scale: 0.98, scaleCompact: 0.97 },
  /** Web-only springs (sampled into CSS `linear()` easings by build-css; see `springEasing`). */
  webSpring: {
    snappy: { stiffness: 520, damping: 46, mass: 1 }, // press release, toggles (no overshoot)
    bouncy: { stiffness: 380, damping: 21, mass: 1 }, // pills, badges, +/check morph
    soft: { stiffness: 210, damping: 26, mass: 1 }, // sheets, cards settling
    liquid: { stiffness: 260, damping: 16, mass: 1 }, // selection pill travel (visible overshoot)
  },
  reveal: { distance: 14, duration: 520, stagger: 55 },
  swipe: { rotateDeg: 8, dismissVelocity: 900, dismissDistanceRatio: 0.35 },
  stagger: { item: 40, maxItems: 8 },
} as const;

export const haptics = {
  tap: "selection", // chips, tabs, toggles
  press: "impactLight", // card press-in confirm (optional, off by default)
  success: "notificationSuccess", // bookmark saved, shared
  warning: "notificationWarning", // offline, rate limit
  error: "notificationError",
  swipeCommit: "impactMedium", // swipe card passes threshold
  breaking: "notificationWarning", // in-app breaking banner shown
  pullRefresh: "impactLight",
} as const;

// ---------------------------------------------------------------- icons (Lucide, exact names; PascalCase for lucide-react / lucide-react-native)
export const icons = {
  tabs: { home: "House", discover: "Compass", search: "Search", rehber: "MapPinned", profile: "UserRound" },
  actions: {
    summary: "Sparkles",
    listen: "Headphones",
    play: "Play",
    pause: "Pause",
    save: "Bookmark",
    share: "Share2",
    external: "ExternalLink",
    copy: "Copy",
    report: "Flag",
    more: "Ellipsis",
    close: "X",
    back: "ChevronLeft",
    next: "ChevronRight",
    expand: "ChevronDown",
    refresh: "RefreshCw",
    filter: "SlidersHorizontal",
    settings: "Settings",
    follow: "Plus",
    following: "Check",
    mute: "BellOff",
    notify: "Bell",
    qr: "QrCode",
    translate: "Languages",
    textSize: "ALargeSmall",
  },
  status: {
    breaking: "Zap",
    offline: "WifiOff",
    error: "TriangleAlert",
    info: "Info",
    verified: "BadgeCheck",
    time: "Clock",
    updated: "RotateCw",
    sources: "Layers",
    ai: "Sparkles",
    sponsored: "Megaphone",
  },
  categories: {
    gundem: "Newspaper",
    siyaset: "Landmark",
    ekonomi: "TrendingUp",
    spor: "Trophy",
    teknoloji: "Cpu",
    yasam: "Coffee",
    magazin: "Clapperboard",
    dunya: "Globe",
  },
  rehber: {
    weather: "CloudSun",
    fx: "BadgeTurkishLira",
    gold: "Coins",
    prayer: "Moon",
    pharmacy: "Cross",
    holiday: "CalendarDays",
    emergency: "Siren",
    power: "PlugZap",
    flights: "Plane",
    ferry: "Ship",
  },
  // Lucide v1 dropped brand logos: neutral Lucide fallbacks here; real brand glyphs come from simple-icons slugs in `brandGlyphs`.
  share: {
    whatsapp: "MessageCircle",
    instagram: "Camera",
    facebook: "Users",
    link: "Link",
    image: "Image",
    system: "Share",
  },
  brandGlyphs: { whatsapp: "whatsapp", instagram: "instagram", facebook: "facebook" },
  theme: { light: "Sun", dark: "Moon", system: "SunMoon" },
} as const;

export const tokens = {
  palette,
  colors,
  categoryColors,
  categoryIds,
  spacing,
  radii,
  breakpoints,
  layout,
  fontFamilies,
  nativeFonts,
  fontWeights,
  type,
  shadows,
  glass,
  zIndex,
  motion,
  haptics,
  icons,
} as const;

export type ThemeName = "light" | "dark";

/** Theme mode "auto": dark in the evening and at night (local hour 19-6). Shared by web (inline script) and mobile. */
export const AUTO_DARK_FROM = 19;
export const AUTO_DARK_TO = 7;
export const autoIsDark = (hour: number): boolean => hour >= AUTO_DARK_FROM || hour < AUTO_DARK_TO;
export type ColorToken = keyof typeof light;
