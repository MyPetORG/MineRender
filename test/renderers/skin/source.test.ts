// test/renderers/skin/source.test.ts
import { describe, it, expect } from "vitest";
import { classifySkinString, resolveSkinUrl } from "../../../src/renderers/skin/source";

describe("classifySkinString", () => {
  it("recognises a dashed or undashed UUID", () => {
    expect(classifySkinString("853c80ef3c3749fdaa49938b674adae6")).toEqual({
      uuid: "853c80ef3c3749fdaa49938b674adae6",
    });
    expect(classifySkinString("853c80ef-3c37-49fd-aa49-938b674adae6")).toEqual({
      uuid: "853c80ef-3c37-49fd-aa49-938b674adae6",
    });
  });
  it("recognises a username (1-16 word chars)", () => {
    expect(classifySkinString("Notch")).toEqual({ username: "Notch" });
    expect(classifySkinString("a_16_char_userna")).toEqual({ username: "a_16_char_userna" });
  });
  it("treats anything with a path/scheme/dot as a URL", () => {
    expect(classifySkinString("https://example.com/skin.png")).toEqual({
      url: "https://example.com/skin.png",
    });
    expect(classifySkinString("/skins/steve.png")).toEqual({ url: "/skins/steve.png" });
    expect(classifySkinString("data:image/png;base64,AAAA")).toEqual({
      url: "data:image/png;base64,AAAA",
    });
  });
});

describe("resolveSkinUrl", () => {
  it("passes a direct url through", () => {
    expect(resolveSkinUrl({ url: "https://x/y.png" })).toBe("https://x/y.png");
    expect(resolveSkinUrl("https://x/y.png")).toBe("https://x/y.png");
  });
  it("resolves a UUID via mc-heads (dashes stripped)", () => {
    expect(resolveSkinUrl({ uuid: "853c80ef-3c37-49fd-aa49-938b674adae6" })).toBe(
      "https://mc-heads.net/skin/853c80ef3c3749fdaa49938b674adae6",
    );
  });
  it("resolves a username via mc-heads", () => {
    expect(resolveSkinUrl("Notch")).toBe("https://mc-heads.net/skin/Notch");
    expect(resolveSkinUrl({ username: "a b" })).toBe("https://mc-heads.net/skin/a%20b");
  });
  it("resolves a MineSkin id via the MineSkin texture endpoint", () => {
    expect(resolveSkinUrl({ mineskin: "ba28f02bac644995a85ec0496c3f0968" })).toBe(
      "https://api.mineskin.org/v2/skins/ba28f02bac644995a85ec0496c3f0968/texture",
    );
  });
  it("throws when the source carries nothing", () => {
    expect(() => resolveSkinUrl({})).toThrow();
  });
});
