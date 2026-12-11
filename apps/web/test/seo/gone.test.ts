import { describe, expect, it } from "vitest";
import { goneTarget } from "@/lib/gone";

describe("goneTarget", () => {
  it("detects story and article detail paths", () => {
    expect(goneTarget("/haber/baslik-0b0wbkpw")).toEqual({ kind: "stories", shortId: "0b0wbkpw" });
    expect(goneTarget("/gundem/baslik-2eqf0c0z")).toEqual({ kind: "articles", shortId: "2eqf0c0z" });
    expect(goneTarget("/en/haber/baslik-0b0wbkpw")).toEqual({ kind: "stories", shortId: "0b0wbkpw" });
  });
  it("ignores hubs and unknown paths", () => {
    expect(goneTarget("/gundem")).toBeNull();
    expect(goneTarget("/arama")).toBeNull();
    expect(goneTarget("/nope/baslik-2eqf0c0z")).toBeNull();
  });
});
