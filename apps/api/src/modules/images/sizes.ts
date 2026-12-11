export const IMAGE_WIDTHS = [320, 480, 640, 800, 1080, 1200, 1600] as const;
export type ImageWidth = (typeof IMAGE_WIDTHS)[number];
export const IMAGE_FORMATS = ["webp", "avif", "jpg"] as const;
export type ImageFormat = (typeof IMAGE_FORMATS)[number];

export const MIME: Record<ImageFormat, string> = {
  webp: "image/webp",
  avif: "image/avif",
  jpg: "image/jpeg",
};

export function isWidth(n: number): n is ImageWidth {
  return (IMAGE_WIDTHS as readonly number[]).includes(n);
}
export function parseFormat(ext: string): ImageFormat | null {
  const e = ext.toLowerCase();
  if (e === "jpeg") return "jpg";
  return (IMAGE_FORMATS as readonly string[]).includes(e) ? (e as ImageFormat) : null;
}
/** Smallest allowed width >= requested (used to snap legacy `w=` values), capped at the largest. */
export function snapWidth(w: number): ImageWidth {
  return IMAGE_WIDTHS.find((x) => x >= w) ?? (IMAGE_WIDTHS[IMAGE_WIDTHS.length - 1] as ImageWidth);
}
