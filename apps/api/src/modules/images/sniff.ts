export type ImageKind = "jpeg" | "png" | "webp" | "gif" | "avif";

/**
 * Content sniffing by magic bytes. We never trust the upstream Content-Type: only these raster
 * formats are decoded. SVG, HTML, PDF, ICO, BMP... are rejected (SVG can carry scripts).
 */
export function sniffImage(buf: Buffer): ImageKind | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  const head = buf.subarray(0, 4).toString("latin1");
  if (head === "GIF8") return "gif";
  if (head === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  if (buf.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("latin1");
    if (brand === "avif" || brand === "avis") return "avif";
  }
  return null;
}
