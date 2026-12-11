import { createHash } from "node:crypto";
import { readdirSync, rmSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface DiskCacheOptions {
  dir: string;
  maxBytes: number;
  ttlMs: number;
  now?: () => number;
}
export interface CacheMeta {
  path: string;
  size: number;
  mtimeMs: number;
  etag: string;
  fresh: boolean;
}

/**
 * Size-bounded LRU disk cache with TTL. Layout: `<dir>/<shard>/<imageId>-<tag>/<width>.<ext>`
 * where `tag` is a short hash of the upstream URL (a changed URL never serves old bytes) and the
 * shard is the last two characters of the id. Purging an image id removes every variant.
 * Recency is tracked in memory (seeded from mtime at the first scan) and mirrored with utimes.
 */
export class DiskImageCache {
  private index = new Map<string, { size: number; last: number }>();
  private total = 0;
  private scanned: Promise<void> | null = null;
  private now: () => number;
  constructor(private o: DiskCacheOptions) {
    this.now = o.now ?? Date.now;
  }

  get dir(): string {
    return this.o.dir;
  }
  static tagOf(url: string): string {
    return createHash("sha1").update(url).digest("hex").slice(0, 8);
  }
  private dirOf(imageId: string, tag: string): string {
    return join(
      this.o.dir,
      imageId
        .slice(-2)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "_"),
      `${imageId}-${tag}`,
    );
  }
  pathOf(imageId: string, tag: string, w: number, ext: string): string {
    return join(this.dirOf(imageId, tag), `${w}.${ext}`);
  }
  // Not derived from mtime: read() touches files for the LRU and utimes() float rounding can shift mtimeMs by 1 ms,
  // which used to change the ETag between requests. Path = (image id, source tag, width, ext), so path + size is stable.
  private etagOf(path: string, size: number, _mtimeMs: number): string {
    const rel = path.slice(this.o.dir.length);
    return `"${createHash("sha1").update(`${rel}|${size}`).digest("base64url").slice(0, 22)}"`;
  }

  private scan(): Promise<void> {
    this.scanned ??= (async () => {
      const walk = async (d: string, depth: number): Promise<void> => {
        let names: string[];
        try {
          names = await readdir(d);
        } catch {
          return;
        }
        for (const n of names) {
          const p = join(d, n);
          if (depth < 2) await walk(p, depth + 1);
          else {
            try {
              const st = await stat(p);
              if (st.isFile() && !n.endsWith(".tmp")) this.add(p, st.size, st.mtimeMs);
            } catch {
              /* raced with a delete */
            }
          }
        }
      };
      await walk(this.o.dir, 0);
    })();
    return this.scanned;
  }
  private add(path: string, size: number, last: number) {
    const prev = this.index.get(path);
    if (prev) this.total -= prev.size;
    this.index.set(path, { size, last });
    this.total += size;
  }
  private drop(path: string) {
    const prev = this.index.get(path);
    if (prev) {
      this.total -= prev.size;
      this.index.delete(path);
    }
  }

  async get(imageId: string, tag: string, w: number, ext: string): Promise<CacheMeta | null> {
    await this.scan();
    const path = this.pathOf(imageId, tag, w, ext);
    let st: Awaited<ReturnType<typeof stat>>;
    try {
      st = await stat(path);
    } catch {
      this.drop(path);
      return null;
    }
    this.add(path, st.size, this.now());
    return {
      path,
      size: st.size,
      mtimeMs: st.mtimeMs,
      etag: this.etagOf(path, st.size, st.mtimeMs),
      fresh: this.now() - st.mtimeMs < this.o.ttlMs,
    };
  }
  async read(meta: CacheMeta): Promise<Buffer> {
    const b = await readFile(meta.path);
    const t = new Date(this.now());
    void utimes(meta.path, t, new Date(meta.mtimeMs)).catch(() => undefined);
    return b;
  }
  async put(imageId: string, tag: string, w: number, ext: string, buf: Buffer): Promise<CacheMeta> {
    await this.scan();
    const path = this.pathOf(imageId, tag, w, ext);
    await mkdir(join(path, ".."), { recursive: true });
    const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tmp, buf);
    await rename(tmp, path);
    const st = await stat(path);
    this.add(path, st.size, this.now());
    await this.evict();
    return {
      path,
      size: st.size,
      mtimeMs: st.mtimeMs,
      etag: this.etagOf(path, st.size, st.mtimeMs),
      fresh: true,
    };
  }
  private async evict(): Promise<void> {
    if (this.total <= this.o.maxBytes) return;
    const target = this.o.maxBytes * 0.9;
    const order = [...this.index.entries()].sort((a, b) => a[1].last - b[1].last);
    for (const [p] of order) {
      if (this.total <= target) break;
      await rm(p, { force: true });
      this.drop(p);
    }
  }
  /** Remove every cached variant of an image id (synchronous: callable inside a DB transaction). */
  purge(imageId: string): number {
    const shard = join(
      this.o.dir,
      imageId
        .slice(-2)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "_"),
    );
    let dirs: string[];
    try {
      dirs = readdirSync(shard);
    } catch {
      return 0;
    }
    let n = 0;
    for (const d of dirs) {
      if (!d.startsWith(`${imageId}-`)) continue;
      const full = join(shard, d);
      try {
        n += readdirSync(full).filter((f) => !f.endsWith(".tmp")).length;
      } catch {
        /* gone */
      }
      for (const p of [...this.index.keys()])
        if (p.startsWith(`${full}/`) || p.startsWith(`${full}\\`)) this.drop(p);
      rmSync(full, { recursive: true, force: true });
    }
    return n;
  }
  stats(): { files: number; bytes: number } {
    return { files: this.index.size, bytes: this.total };
  }
}
