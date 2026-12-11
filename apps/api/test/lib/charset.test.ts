import { describe, expect, it } from "vitest";
import { decodeBody } from "../../src/lib/charset";

const tr = "Şişli çağrı İğdır ığ";
const enc1254 = (s: string) => {
  const map: Record<string, number> = {
    Ş: 0xde,
    ş: 0xfe,
    ç: 0xe7,
    ğ: 0xf0,
    İ: 0xdd,
    ı: 0xfd,
    ö: 0xf6,
    ü: 0xfc,
    Ğ: 0xd0,
  };
  return Buffer.from([...s].map((c) => map[c] ?? c.charCodeAt(0)));
};
describe("decodeBody", () => {
  it("handles UTF-8 BOM", () => {
    const b = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(tr)]);
    expect(decodeBody(b, "text/html")).toMatchObject({ text: tr, source: "bom" });
  });
  it("uses header charset windows-1254 and iso-8859-9", () => {
    expect(decodeBody(enc1254(tr), "text/html; charset=windows-1254").text).toBe(tr);
    expect(decodeBody(enc1254(tr), "text/html; charset=ISO-8859-9").text).toBe(tr);
  });
  it("sniffs meta charset and xml declaration", () => {
    const html = Buffer.concat([Buffer.from('<html><head><meta charset="iso-8859-9"></head>'), enc1254(tr)]);
    expect(decodeBody(html, "text/html").text).toContain(tr);
    const xml = Buffer.concat([
      Buffer.from('<?xml version="1.0" encoding="windows-1254"?><a>'),
      enc1254(tr),
      Buffer.from("</a>"),
    ]);
    expect(decodeBody(xml, "application/xml").text).toContain(tr);
  });
  it("defaults to utf-8, falls back to windows-1254 on invalid undeclared bytes", () => {
    expect(decodeBody(Buffer.from(tr), "text/plain")).toMatchObject({ text: tr, charset: "utf-8" });
    expect(decodeBody(enc1254(tr), "text/plain")).toMatchObject({
      text: tr,
      charset: "windows-1254",
      source: "fallback",
    });
  });
});
