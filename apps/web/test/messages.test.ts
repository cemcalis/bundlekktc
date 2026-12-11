import { describe, expect, it } from "vitest";
import { buildMessages, mergeMessages, nestMessages } from "@/i18n/messages";

describe("nestMessages", () => {
  it("nests dotted keys", () => {
    expect(nestMessages({ "tab.akis": "Akış", "tab.ara": "Ara", top: "x" })).toEqual({
      tab: { akis: "Akış", ara: "Ara" },
      top: "x",
    });
  });
  it("keeps a leaf that is also a namespace under _ (both orders)", () => {
    expect(nestMessages({ "a.b": "leaf", "a.b.c": "child" })).toEqual({
      a: { b: { _: "leaf", c: "child" } },
    });
    expect(nestMessages({ "a.b.c": "child", "a.b": "leaf" })).toEqual({
      a: { b: { _: "leaf", c: "child" } },
    });
  });
  it("substitutes {brand} and keeps ICU placeholders", () => {
    const n = nestMessages({ "x.y": "{brand} {count, plural, one {# a} other {# b}}" }, "Foo");
    expect(n).toEqual({ x: { y: "Foo {count, plural, one {# a} other {# b}}" } });
  });
});

describe("mergeMessages / buildMessages", () => {
  it("deep merges without mutating", () => {
    const a = { x: { a: "1", b: "2" } };
    const b = { x: { b: "3" }, y: "4" };
    expect(mergeMessages(a, b)).toEqual({ x: { a: "1", b: "3" }, y: "4" });
    expect(a).toEqual({ x: { a: "1", b: "2" } });
  });
  const shared = { tr: { "k.one": "bir", "k.two": "iki" }, en: { "k.one": "one" } };
  it("tr is complete", () => {
    expect(buildMessages("tr", {}, shared)).toEqual({ k: { one: "bir", two: "iki" } });
  });
  it("incomplete locale falls back en then tr", () => {
    expect(buildMessages("de", {}, shared)).toEqual({ k: { one: "one", two: "iki" } });
    expect(buildMessages("en", {}, shared)).toEqual({ k: { one: "one", two: "iki" } });
  });
  it("RTL pages isolate fallback text as one LTR run and leave their own translations alone", () => {
    const out = buildMessages("ar", {}, { ...shared, ar: { "k.one": "واحد" } });
    expect(out).toEqual({ k: { one: "واحد", two: "\u2066iki\u2069" } });
  });
  it("local json overrides shared and falls back per chain", () => {
    const out = buildMessages(
      "en",
      { tr: { L: { a: "tr-a", b: "tr-b" } }, en: { L: { a: "en-a" } } },
      shared,
    );
    expect(out.L).toEqual({ a: "en-a", b: "tr-b" });
  });
});
