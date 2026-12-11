import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import type { AdaDb } from "../../src/db";
import { articleImages } from "../../src/db/schema";
import { nowIso } from "../../src/db/util";

export async function gradientJpeg(w: number, h: number, withExif = false): Promise<Buffer> {
  const raw = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      raw[i] = Math.round((x / w) * 255);
      raw[i + 1] = Math.round((y / h) * 255);
      raw[i + 2] = 128;
    }
  let p = sharp(raw, { raw: { width: w, height: h, channels: 3 } });
  if (withExif) p = p.withExif({ IFD0: { Copyright: "SECRET-COPYRIGHT", Artist: "SECRET-ARTIST" } });
  return p.jpeg({ quality: 85 }).toBuffer();
}
export const solid = (w: number, h: number, rgb: [number, number, number], fmt: "png" | "jpeg" = "png") =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: rgb[0], g: rgb[1], b: rgb[2] } } })
    [fmt]()
    .toBuffer();

export interface TestImageServer {
  url: string;
  port: number;
  hits: Map<string, number>;
  close(): Promise<void>;
}
/** Local origin serving generated test images and hostile payloads. */
export async function startImageServer(): Promise<TestImageServer> {
  const jpg = await gradientJpeg(1600, 900, true);
  const png = await solid(900, 600, [200, 30, 30]);
  const bomb = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: "#fff" } })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const hits = new Map<string, number>();
  let port = 0;
  const server: Server = createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0] as string;
    hits.set(path, (hits.get(path) ?? 0) + 1);
    const send = (
      status: number,
      type: string,
      body: Buffer | string,
      extra: Record<string, string> = {},
    ) => {
      res.writeHead(status, { "content-type": type, ...extra });
      res.end(body);
    };
    switch (path) {
      case "/a.jpg":
        return send(200, "image/jpeg", jpg);
      case "/b.png":
        return send(200, "image/png", png);
      case "/small.jpg":
        return gradientJpeg(300, 200).then((b) => send(200, "image/jpeg", b));
      case "/bomb.png":
        return send(200, "image/png", bomb);
      case "/page.html":
        return send(200, "text/html", "<html><script>alert(1)</script></html>");
      case "/svg.svg":
        return send(200, "image/svg+xml", '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
      case "/fake.jpg":
        return send(200, "image/jpeg", "<html>this is not an image at all, just html text</html>");
      case "/missing.jpg":
        return send(404, "text/plain", "nope");
      case "/redir-private":
        return send(302, "text/plain", "", { location: "http://169.254.169.254/latest/a.jpg" });
      case "/redir-otherhost":
        return send(302, "text/plain", "", { location: `http://localhost:${port}/a.jpg` });
      default:
        return send(404, "text/plain", "nope");
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    hits,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

/** Insert an article_images row for the first visible demo article; returns ids. */
let seq = 0;
export function addImage(
  db: AdaDb,
  articleId: string,
  url: string,
  o: Partial<typeof articleImages.$inferInsert> = {},
): string {
  const id = o.id ?? `01TESTIMG${Math.random().toString(36).slice(2, 12).toUpperCase().padEnd(10, "0")}`;
  db.db
    .insert(articleImages)
    .values({
      id,
      articleId,
      kind: "feed",
      originalUrl: `${url}${url.includes("?") ? "&" : "?"}n=${++seq}`,
      allowed: true,
      isPrimary: false,
      createdAt: nowIso(),
      ...o,
    })
    .run();
  return id;
}

/** Minimal Fastify app with one module plugin (avoids mounting every module via autoload). */
export async function miniApp(
  db: AdaDb,
  plugin: import("fastify-type-provider-zod").FastifyPluginAsyncZod,
  config: Partial<import("../../src/config").Config> = {},
) {
  const { default: Fastify } = await import("fastify");
  const { serializerCompiler, validatorCompiler } = await import("fastify-type-provider-zod");
  const { loadConfig } = await import("../../src/config");
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate("config", { ...loadConfig({}), NODE_ENV: "test" as const, ...config });
  app.decorate("ada", db);
  await app.register(plugin);
  await app.ready();
  return app;
}
