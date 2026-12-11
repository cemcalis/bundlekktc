import sharp from "sharp";
import { rgbaToThumbHash } from "thumbhash";
import { graphicStats, looksGraphic } from "./quality";
import type { ImageFormat } from "./sizes";
import { type ImageKind, sniffImage } from "./sniff";

export const MAX_INPUT_PIXELS = 40_000_000;

export class ImageRejected extends Error {
  constructor(
    public readonly reason: "not_image" | "too_many_pixels" | "decode_failed" | "too_small",
    message?: string,
  ) {
    super(message ?? reason);
    this.name = "ImageRejected";
  }
}

export interface ImageMeta {
  width: number;
  height: number;
  thumbhash: string;
  dominantColor: string;
  /** logo / crest / chart on a white page: not usable as a hero photo (see quality.ts) */
  graphic: boolean;
}
export interface Rendered {
  data: Buffer;
  width: number;
  height: number;
  format: ImageFormat;
}

/** Counting semaphore with a bounded wait queue (overflow rejects so callers can answer 503). */
export class Semaphore {
  private active = 0;
  private queue: Array<() => void> = [];
  constructor(
    private readonly limit: number,
    private readonly maxQueue = 64,
  ) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.limit) {
      if (this.queue.length >= this.maxQueue) throw new ImageBusy();
      await new Promise<void>((res) => this.queue.push(res));
    } else this.active++;
    try {
      return await fn();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.active--;
    }
  }
  get pending(): number {
    return this.queue.length;
  }
}
export class ImageBusy extends Error {
  constructor() {
    super("image pipeline busy");
    this.name = "ImageBusy";
  }
}

function guard(buf: Buffer): ImageKind {
  const kind = sniffImage(buf);
  if (!kind) throw new ImageRejected("not_image");
  return kind;
}
const open = (buf: Buffer) =>
  sharp(buf, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false });

/** Resize to at most `width` px wide (never enlarges), auto-orient, strip all metadata, re-encode. */
export async function renderVariant(buf: Buffer, width: number, format: ImageFormat): Promise<Rendered> {
  guard(buf);
  try {
    let p = open(buf).rotate().resize({ width, withoutEnlargement: true, fit: "inside" });
    // Default sharp output drops EXIF/XMP/ICC-unrelated metadata: we never call withMetadata().
    if (format === "webp") p = p.webp({ quality: 78, effort: 4 });
    else if (format === "avif") p = p.avif({ quality: 50, effort: 2 });
    else p = p.flatten({ background: "#ffffff" }).jpeg({ quality: 80, mozjpeg: true, progressive: true }); // ada-allow-color
    const { data, info } = await p.toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height, format };
  } catch (e) {
    if (e instanceof ImageRejected) throw e;
    const msg = e instanceof Error ? e.message : String(e);
    if (/pixel limit|exceeds/i.test(msg)) throw new ImageRejected("too_many_pixels", msg);
    throw new ImageRejected("decode_failed", msg);
  }
}

const hex2 = (n: number) =>
  Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, "0");

/** Natural size (after EXIF orientation), thumbhash (base64) and dominant colour (#rrggbb). */
export async function computeImageMeta(buf: Buffer): Promise<ImageMeta> {
  guard(buf);
  try {
    const rotated = await open(buf).rotate().toBuffer({ resolveWithObject: true });
    const full = rotated.info;
    const small = await sharp(rotated.data, { limitInputPixels: MAX_INPUT_PIXELS })
      .resize(100, 100, { fit: "inside" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const hash = rgbaToThumbHash(small.info.width, small.info.height, small.data);
    const { dominant } = await sharp(small.data, {
      raw: { width: small.info.width, height: small.info.height, channels: 4 },
    }).stats();
    return {
      width: full.width,
      height: full.height,
      thumbhash: Buffer.from(hash).toString("base64"),
      dominantColor: `#${hex2(dominant.r)}${hex2(dominant.g)}${hex2(dominant.b)}`,
      graphic: looksGraphic(graphicStats(small.data, small.info.width, small.info.height)),
    };
  } catch (e) {
    if (e instanceof ImageRejected) throw e;
    const msg = e instanceof Error ? e.message : String(e);
    throw new ImageRejected(/pixel limit|exceeds/i.test(msg) ? "too_many_pixels" : "decode_failed", msg);
  }
}
