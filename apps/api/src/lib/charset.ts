/** Charset detection + decoding (UTF-8, windows-1254, ISO-8859-9, BOM, meta/XML sniffing). */
export function charsetFromContentType(ct: string | undefined | null): string | undefined {
  const m = /charset\s*=\s*"?([\w:.-]+)"?/i.exec(ct ?? "");
  return m?.[1]?.toLowerCase();
}
export function normalizeCharset(label: string | undefined): string | undefined {
  if (!label) return undefined;
  const l = label.trim().toLowerCase();
  const map: Record<string, string> = {
    utf8: "utf-8",
    latin5: "windows-1254",
    "iso-8859-9": "windows-1254",
    "iso8859-9": "windows-1254",
    "iso_8859-9": "windows-1254",
    cp1254: "windows-1254",
    "x-cp1254": "windows-1254",
    "windows-1254": "windows-1254",
    ibm857: "ibm857",
    "iso-8859-1": "windows-1252",
    latin1: "windows-1252",
    "us-ascii": "utf-8",
  };
  const v = map[l] ?? l;
  try {
    new TextDecoder(v);
    return v;
  } catch {
    return undefined;
  }
}
function sniff(buf: Uint8Array): string | undefined {
  const head = Buffer.from(buf.subarray(0, 4096)).toString("latin1");
  const xml = /^\s*<\?xml[^>]*encoding\s*=\s*["']([\w.:-]+)["']/i.exec(head);
  if (xml) return xml[1];
  const meta1 = /<meta[^>]+charset\s*=\s*["']?\s*([\w:.-]+)/i.exec(head);
  if (meta1) return meta1[1];
  const meta2 =
    /<meta[^>]+http-equiv\s*=\s*["']?content-type["']?[^>]*content\s*=\s*["'][^"']*charset=([\w:.-]+)/i.exec(
      head,
    );
  return meta2?.[1];
}
export interface Decoded {
  text: string;
  charset: string;
  source: "bom" | "header" | "sniff" | "utf8" | "fallback";
}
export function decodeBody(buf: Uint8Array, contentType?: string | null): Decoded {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return { text: new TextDecoder("utf-8").decode(buf.subarray(3)), charset: "utf-8", source: "bom" };
  }
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return { text: new TextDecoder("utf-16le").decode(buf.subarray(2)), charset: "utf-16le", source: "bom" };
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return { text: new TextDecoder("utf-16be").decode(buf.subarray(2)), charset: "utf-16be", source: "bom" };
  }
  const fromHeader = normalizeCharset(charsetFromContentType(contentType));
  if (fromHeader)
    return { text: new TextDecoder(fromHeader).decode(buf), charset: fromHeader, source: "header" };
  const fromSniff = normalizeCharset(sniff(buf));
  if (fromSniff) return { text: new TextDecoder(fromSniff).decode(buf), charset: fromSniff, source: "sniff" };
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(buf), charset: "utf-8", source: "utf8" };
  } catch {
    // undeclared and not valid UTF-8: Turkish legacy default
    return { text: new TextDecoder("windows-1254").decode(buf), charset: "windows-1254", source: "fallback" };
  }
}
