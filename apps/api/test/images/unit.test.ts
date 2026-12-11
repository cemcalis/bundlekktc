import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { DiskImageCache } from "../../src/modules/images/disk-cache";
import { computeImageMeta, ImageRejected, renderVariant, Semaphore } from "../../src/modules/images/process";
import { signVariant, variantUrl, verifyVariant } from "../../src/modules/images/sign";
import { IMAGE_WIDTHS, snapWidth } from "../../src/modules/images/sizes";
import { sniffImage } from "../../src/modules/images/sniff";
import { gradientJpeg, solid } from "./helpers";

describe("sniffImage", () => {
  it("recognises raster formats by magic bytes and rejects everything else", async () => {
    expect(sniffImage(await gradientJpeg(20, 20))).toBe("jpeg");
    expect(sniffImage(await solid(8, 8, [1, 2, 3]))).toBe("png");
    expect(
      sniffImage(
        await sharp(await solid(8, 8, [1, 2, 3]))
          .webp()
          .toBuffer(),
      ),
    ).toBe("webp");
    expect(
      sniffImage(
        await sharp(await solid(8, 8, [1, 2, 3]))
          .avif()
          .toBuffer(),
      ),
    ).toBe("avif");
    expect(sniffImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(sniffImage(Buffer.from("<html><body>hello world</body></html>"))).toBeNull();
    expect(sniffImage(Buffer.from("%PDF-1.7 something something"))).toBeNull();
    expect(sniffImage(Buffer.alloc(4))).toBeNull();
  });
});

describe("renderVariant / computeImageMeta", () => {
  it("resizes without enlarging, converts, and strips metadata", async () => {
    const src = await gradientJpeg(1600, 900, true);
    expect((await sharp(src).metadata()).exif).toBeDefined();
    for (const fmt of ["webp", "avif", "jpg"] as const) {
      const r = await renderVariant(src, 640, fmt);
      expect(r.width).toBe(640);
      expect(r.height).toBe(360);
      const m = await sharp(r.data).metadata();
      expect(m.format).toBe(fmt === "jpg" ? "jpeg" : fmt === "avif" ? "heif" : "webp");
      expect(m.exif).toBeUndefined();
      expect(r.data.includes(Buffer.from("SECRET-COPYRIGHT"))).toBe(false);
    }
    const small = await renderVariant(await gradientJpeg(300, 200), 1200, "webp");
    expect(small.width).toBe(300);
  });
  it("rejects non-images and pixel bombs", async () => {
    await expect(
      renderVariant(Buffer.from("<html>not an image, really not at all</html>"), 320, "webp"),
    ).rejects.toMatchObject({
      reason: "not_image",
    });
    const bomb = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: "#fff" } })
      .png()
      .toBuffer();
    await expect(renderVariant(bomb, 320, "webp")).rejects.toBeInstanceOf(ImageRejected);
    await expect(renderVariant(bomb, 320, "webp")).rejects.toMatchObject({ reason: "too_many_pixels" });
  });
  it("computes thumbhash, dominant colour and natural size", async () => {
    const m = await computeImageMeta(await solid(200, 100, [220, 20, 20], "jpeg"));
    expect(m.width).toBe(200);
    expect(m.height).toBe(100);
    expect(Buffer.from(m.thumbhash, "base64").length).toBeGreaterThan(10);
    expect(m.dominantColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(Number.parseInt(m.dominantColor.slice(1, 3), 16)).toBeGreaterThan(180);
  });
  it("applies EXIF orientation to the natural size", async () => {
    const rotated = await sharp(await gradientJpeg(400, 200))
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const m = await computeImageMeta(rotated);
    expect([m.width, m.height]).toEqual([200, 400]);
  });
});

describe("signature", () => {
  const secret = "unit-test-secret-0123456789";
  const now = 1_800_000_000;
  it("verifies and rejects tampering of every signed component", () => {
    const { sig } = signVariant(secret, "ID123456789", 640, "webp");
    expect(verifyVariant(secret, "ID123456789", 640, "webp", sig, undefined, now)).toEqual({ ok: true });
    expect(verifyVariant(secret, "ID123456780", 640, "webp", sig, undefined, now)).toMatchObject({
      ok: false,
      reason: "bad_signature",
    });
    expect(verifyVariant(secret, "ID123456789", 800, "webp", sig, undefined, now)).toMatchObject({
      ok: false,
    });
    expect(verifyVariant(secret, "ID123456789", 640, "avif", sig, undefined, now)).toMatchObject({
      ok: false,
    });
    expect(
      verifyVariant("another-secret-0123456789", "ID123456789", 640, "webp", sig, undefined, now),
    ).toMatchObject({ ok: false });
    expect(
      verifyVariant(secret, "ID123456789", 640, "webp", `${sig.slice(0, -1)}x`, undefined, now),
    ).toMatchObject({ ok: false });
    expect(verifyVariant(secret, "ID123456789", 640, "webp", undefined, undefined, now)).toMatchObject({
      reason: "missing",
    });
  });
  it("binds and enforces the expiry", () => {
    const { sig, exp } = signVariant(secret, "ID123456789", 640, "webp", now + 100);
    expect(verifyVariant(secret, "ID123456789", 640, "webp", sig, String(exp), now)).toEqual({ ok: true });
    expect(
      verifyVariant(secret, "ID123456789", 640, "webp", sig, String(now + 100), now + 200),
    ).toMatchObject({ reason: "expired" });
    // extending the expiry without re-signing fails
    expect(verifyVariant(secret, "ID123456789", 640, "webp", sig, String(now + 99999), now)).toMatchObject({
      ok: false,
    });
    // adding an expiry to a non-expiring signature fails
    const plain = signVariant(secret, "ID123456789", 640, "webp");
    expect(verifyVariant(secret, "ID123456789", 640, "webp", plain.sig, String(now + 5), now)).toMatchObject({
      ok: false,
    });
  });
  it("builds absolute urls with only sig/exp in the query", () => {
    const u = variantUrl("https://x.example/v1/img/", secret, "ABC12345", 480, "webp");
    expect(u).toMatch(/^https:\/\/x\.example\/v1\/img\/ABC12345\/480\.webp\?sig=[\w-]{32}$/);
  });
  it("snaps legacy widths", () => {
    expect(snapWidth(100)).toBe(320);
    expect(snapWidth(641)).toBe(800);
    expect(snapWidth(9999)).toBe(IMAGE_WIDTHS[IMAGE_WIDTHS.length - 1]);
  });
});

describe("DiskImageCache", () => {
  const mk = (o: Partial<ConstructorParameters<typeof DiskImageCache>[0]> = {}, clock = { t: 1_000_000 }) =>
    new DiskImageCache({
      dir: mkdtempSync(join(tmpdir(), "ada-imgcache-")),
      maxBytes: 1000,
      ttlMs: 10_000,
      now: () => clock.t,
      ...o,
    });
  it("stores, serves, expires by TTL and keeps a stable etag", async () => {
    const clock = { t: Date.now() };
    const c = mk({}, clock);
    const put = await c.put("IMGAAAA01", "tag1", 320, "webp", Buffer.alloc(100, 1));
    const hit = await c.get("IMGAAAA01", "tag1", 320, "webp");
    expect(hit?.fresh).toBe(true);
    expect(hit?.etag).toBe(put.etag);
    expect((await c.read(hit as NonNullable<typeof hit>)).length).toBe(100);
    expect(await c.get("IMGAAAA01", "tag2", 320, "webp")).toBeNull(); // other upstream URL tag
    clock.t += 20_000;
    expect((await c.get("IMGAAAA01", "tag1", 320, "webp"))?.fresh).toBe(false);
  });
  it("evicts least-recently-used files when over the size bound", async () => {
    const clock = { t: 1_000 };
    const c = mk({ maxBytes: 450 }, clock);
    await c.put("IMGAAAA01", "t", 320, "webp", Buffer.alloc(200));
    clock.t += 10;
    await c.put("IMGAAAA02", "t", 320, "webp", Buffer.alloc(200));
    clock.t += 10;
    await c.get("IMGAAAA01", "t", 320, "webp"); // touch 01 => 02 is now the oldest
    clock.t += 10;
    await c.put("IMGAAAA03", "t", 320, "webp", Buffer.alloc(200));
    expect(await c.get("IMGAAAA02", "t", 320, "webp")).toBeNull();
    expect(await c.get("IMGAAAA01", "t", 320, "webp")).not.toBeNull();
    expect(await c.get("IMGAAAA03", "t", 320, "webp")).not.toBeNull();
    expect(c.stats().bytes).toBeLessThanOrEqual(450);
  });
  it("purges every variant of one id only", async () => {
    const c = mk({ maxBytes: 10_000 });
    await c.put("IMGAAAA01", "t", 320, "webp", Buffer.alloc(10));
    await c.put("IMGAAAA01", "t", 640, "avif", Buffer.alloc(10));
    await c.put("IMGAAAA02", "t", 320, "webp", Buffer.alloc(10));
    expect(c.purge("IMGAAAA01")).toBe(2);
    expect(await c.get("IMGAAAA01", "t", 320, "webp")).toBeNull();
    expect(await c.get("IMGAAAA02", "t", 320, "webp")).not.toBeNull();
    expect(readdirSync(c.dir).length).toBeGreaterThan(0);
  });
  it("rebuilds its index from disk after a restart", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ada-imgcache-"));
    const a = new DiskImageCache({ dir, maxBytes: 1000, ttlMs: 1e9 });
    await a.put("IMGAAAA01", "t", 320, "webp", Buffer.alloc(300));
    const b = new DiskImageCache({ dir, maxBytes: 1000, ttlMs: 1e9 });
    await b.get("IMGAAAA01", "t", 320, "webp");
    expect(b.stats()).toEqual({ files: 1, bytes: 300 });
  });
});

describe("Semaphore", () => {
  it("limits concurrency and rejects when the queue is full", async () => {
    const s = new Semaphore(1, 1);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const first = s.run(() => gate);
    const second = s.run(async () => "two");
    await expect(s.run(async () => "three")).rejects.toThrow(/busy/);
    release();
    await first;
    expect(await second).toBe("two");
  });
});
