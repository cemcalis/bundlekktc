import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import sharp from "sharp";
import { ulid } from "../../lib/ids";
import { getImageService } from "../images/service";
import { hubForCategory, hubForRehber, loadArticle, loadDigest, loadServices, loadStory } from "./data";
import { loadFonts } from "./fonts";
import * as TPL from "./templates";
import type { CardData, CardFormat, CardVariant, RenderOptions, SocialDeps, SocialSubject } from "./types";

/** Bump when templates change so cached PNGs are re-rendered. */
export const TEMPLATE_VERSION = "2026-11-27.1";

export const FORMAT_SIZE: Record<CardFormat, { w: number; h: number }> = {
  story: { w: 1080, h: 1920 },
  portrait: { w: 1080, h: 1350 },
  square: { w: 1080, h: 1080 },
  og: { w: 1200, h: 630 },
};

export class CardNotFound extends Error {
  constructor(what: string) {
    super(`card subject not found: ${what}`);
  }
}

interface Plan {
  /** Stable description of every render input (hashed for the cache key). */
  key: unknown;
  imageIds: string[];
  /** Subject recorded in social_assets. */
  asset: { kind: string; id: string };
  build: (photos: Map<string, string>) => unknown;
  w: number;
  h: number;
}

export interface RenderResult {
  png: Buffer;
  hash: string;
  cached: boolean;
  usesPublisherImage: boolean;
  /** A planned photo could not be fetched: typographic fallback was rendered and NOT cached. */
  degraded: boolean;
  width: number;
  height: number;
}

const withPhoto = (
  d: CardData,
  id: string | null,
  photos: Map<string, string>,
  credit?: string | null,
): CardData => ({
  ...d,
  photo: id ? (photos.get(id) ?? null) : null,
  source: d.source || credit || "",
});

function planFor(
  deps: SocialDeps,
  subject: SocialSubject,
  fmt: CardFormat,
  variant: CardVariant,
  opts: RenderOptions,
): Plan {
  const th = TPL.theme(variant);
  const purpose = fmt === "og" ? "og" : "social";
  const size = FORMAT_SIZE[fmt];

  if (subject.kind === "story" || subject.kind === "article") {
    const loaded =
      subject.kind === "story"
        ? loadStory(deps, subject.ref, purpose)
        : loadArticle(deps, subject.ref, purpose);
    if (!loaded) throw new CardNotFound(`${subject.kind}:${subject.ref}`);
    const isBreaking = "breaking" in loaded && loaded.breaking;
    const style = opts.style ?? "auto";
    const mode =
      style === "breaking" || (style === "auto" && isBreaking)
        ? "breaking"
        : style === "category"
          ? "category"
          : "standard";
    const useCategory = mode === "category" && fmt === "portrait";
    const imageId = useCategory ? null : loaded.photoImageId;
    return {
      key: { s: subject.kind, d: loaded.data, imageId, mode: useCategory ? "category" : mode },
      imageIds: imageId ? [imageId] : [],
      asset: { kind: subject.kind, id: "shortId" in loaded ? loaded.shortId : subject.ref },
      w: size.w,
      h: size.h,
      build: (photos) => {
        const d = withPhoto(
          loaded.data,
          imageId,
          photos,
          "photoCredit" in loaded ? (loaded.photoCredit as string | null) : null,
        );
        if (mode === "breaking") return TPL.breaking(d, th, fmt);
        if (useCategory) return TPL.categoryColored(d, th);
        return { story: TPL.story, portrait: TPL.portrait, square: TPL.square, og: TPL.og }[fmt](d, th);
      },
    };
  }

  if (subject.kind === "category" || subject.kind === "rehber") {
    const hub =
      subject.kind === "category" ? hubForCategory(deps, subject.slug) : hubForRehber(deps, subject.rehber);
    if (!hub) throw new CardNotFound(`${subject.kind}`);
    const sv =
      subject.kind === "rehber" && subject.rehber === "gunluk" && (fmt === "story" || fmt === "portrait")
        ? loadServices(deps)
        : null;
    const id = subject.kind === "category" ? subject.slug : subject.rehber;
    return {
      key: { s: subject.kind, hub, sv },
      imageIds: [],
      asset: { kind: subject.kind === "category" ? "category" : "services", id },
      w: size.w,
      h: size.h,
      build: () => (sv ? TPL.servicesCard(sv, th, fmt as "story" | "portrait") : TPL.hubCard(hub, th, fmt)),
    };
  }

  // digest carousel slides are always portrait 1080x1350
  const dg = loadDigest(deps, subject.edition, subject.date);
  if (!dg) throw new CardNotFound(`digest:${subject.edition}`);
  const ids = dg.items.map((i) => i.loaded.photoImageId).filter((x): x is string => !!x);
  const pSize = FORMAT_SIZE.portrait;
  return {
    key: {
      s: "digest",
      slide: subject.slide,
      dg: {
        t: dg.title,
        e: dg.edition,
        d: dg.date,
        i: dg.items.map((i) => [i.loaded.data, i.loaded.photoImageId]),
      },
    },
    imageIds: subject.slide === "cover" || subject.slide === "cta" ? [] : ids,
    asset: { kind: "digest", id: `${subject.edition}:${dg.date}` },
    w: pSize.w,
    h: pSize.h,
    build: (photos) => {
      const items = dg.items.map((i) =>
        withPhoto(i.loaded.data, i.loaded.photoImageId, photos, i.loaded.photoCredit),
      );
      const model = { title: dg.title, edition: dg.edition, date: dg.date, items };
      if (subject.slide === "cover") return TPL.digestCover(model, th);
      if (subject.slide === "cta") return TPL.digestCta(model, th);
      const idx = Math.max(1, Math.min(items.length, subject.slide)) - 1;
      return TPL.digestSlide(items[idx], th, idx, items.length);
    },
  };
}

const cacheDirOf = (deps: SocialDeps) =>
  deps.cacheDir ?? process.env.ADA_SOCIAL_CACHE_DIR ?? resolve(process.cwd(), "data/social-cache");

async function defaultLoadPhoto(deps: SocialDeps, imageId: string): Promise<Buffer | null> {
  const svc = getImageService(deps);
  const row = svc.getImage(imageId);
  if (!row?.servable) return null;
  try {
    return await svc.fetchOriginal(row);
  } catch {
    return null;
  }
}

/** Downscale to at most 1600 px wide JPEG: keeps the satori input small. */
async function preparePhoto(buf: Buffer): Promise<string | null> {
  try {
    const out = await sharp(buf, { failOn: "none" })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }) // ada-allow-color
      .jpeg({ quality: 86 })
      .toBuffer();
    return `data:image/jpeg;base64,${out.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function rasterize(tree: unknown, w: number, h: number): Promise<Buffer> {
  // biome-ignore lint/suspicious/noExplicitAny: satori element tree
  const svg = await satori(tree as any, { width: w, height: h, fonts: loadFonts().satori });
  return Buffer.from(
    new Resvg(svg, { fitTo: { mode: "width", value: w }, font: { loadSystemFonts: false } }).render().asPng(),
  );
}

const inflight = new Map<string, Promise<RenderResult>>();
let active = 0;
const waiters: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 3) await new Promise<void>((r) => waiters.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiters.shift()?.();
  }
}

/** Render with disk cache keyed by the hash of all inputs. */
export async function renderCardCached(
  deps: SocialDeps,
  subject: SocialSubject,
  fmt: CardFormat,
  variant: CardVariant,
  opts: RenderOptions = {},
): Promise<RenderResult> {
  const plan = planFor(deps, subject, fmt, variant, opts);
  const hash = createHash("sha256")
    .update(JSON.stringify([TEMPLATE_VERSION, plan.key, fmt, variant, plan.w, plan.h]))
    .digest("hex")
    .slice(0, 32);
  const rel = join(hash.slice(0, 2), `${hash}.png`);
  const file = join(cacheDirOf(deps), rel);
  const usesPublisherImage = plan.imageIds.length > 0;
  const base = { hash, usesPublisherImage, width: plan.w, height: plan.h };
  if (existsSync(file)) return { ...base, png: await readFile(file), cached: true, degraded: false };
  const running = inflight.get(hash);
  if (running) return running;
  const p = slot(async (): Promise<RenderResult> => {
    const photos = new Map<string, string>();
    let degraded = false;
    for (const id of plan.imageIds) {
      const buf = await (deps.loadPhoto ?? ((i: string) => defaultLoadPhoto(deps, i)))(id);
      const uri = buf ? await preparePhoto(buf) : null;
      if (uri) photos.set(id, uri);
      else degraded = true;
    }
    const png = await rasterize(plan.build(photos), plan.w, plan.h);
    if (!degraded) {
      await mkdir(dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, png);
      await rename(tmp, file);
      try {
        deps.db.sqlite
          .prepare(
            `INSERT OR IGNORE INTO social_assets (id, post_id, subject_kind, subject_id, kind, variant, width, height, bytes, input_hash, path, uses_publisher_image, created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .run(
            ulid(),
            null,
            plan.asset.kind,
            plan.asset.id,
            fmt,
            variant,
            plan.w,
            plan.h,
            png.length,
            hash,
            rel,
            usesPublisherImage ? 1 : 0,
            new Date(deps.clock.now()).toISOString(),
          );
      } catch {
        /* asset bookkeeping must never fail a render */
      }
    }
    return { ...base, png, cached: false, degraded };
  }).finally(() => inflight.delete(hash));
  inflight.set(hash, p);
  return p;
}

/** ARCHITECTURE section 6: renderCard(deps, subject, fmt, variant): Promise<Buffer>. */
export async function renderCard(
  deps: SocialDeps,
  subject: SocialSubject,
  fmt: CardFormat,
  variant: CardVariant,
  opts: RenderOptions = {},
): Promise<Buffer> {
  return (await renderCardCached(deps, subject, fmt, variant, opts)).png;
}
