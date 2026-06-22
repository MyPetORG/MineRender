// test/assets/loaders.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { loadJson, loadTextureMeta, AssetLoadError } from "../../src/assets/loaders";
import { McAssetCloudSource } from "../../src/assets/source";
import { AssetCache } from "../../src/assets/cache";

const source = new McAssetCloudSource("1.20");

beforeEach(() => { vi.restoreAllMocks(); });

describe("loadJson", () => {
  it("fetches and parses JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 })));
    const data = await loadJson<{ ok: number }>(source, "/x.json");
    expect(data.ok).toBe(1);
  });

  it("throws AssetLoadError on HTTP failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 404 })));
    await expect(loadJson(source, "/missing.json")).rejects.toBeInstanceOf(AssetLoadError);
  });

  it("dedupes through the cache", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const cache = new AssetCache();
    await Promise.all([loadJson(source, "/y.json", cache), loadJson(source, "/y.json", cache)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws AssetLoadError with undefined status on a network error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const err = await loadJson(source, "/x.json").catch((e) => e);
    expect(err).toBeInstanceOf(AssetLoadError);
    expect((err as AssetLoadError).status).toBeUndefined();
    expect((err as AssetLoadError).url).toBe("https://assets.mcasset.cloud/1.20/x.json");
  });

  it("sets url and status on an HTTP error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 404 })));
    const err = await loadJson(source, "/missing.json").catch((e) => e);
    expect(err).toBeInstanceOf(AssetLoadError);
    expect((err as AssetLoadError).status).toBe(404);
    expect((err as AssetLoadError).url).toBe("https://assets.mcasset.cloud/1.20/missing.json");
  });
});

describe("loadTextureMeta", () => {
  const urls = (m: { mock: { calls: unknown[][] } }) => m.mock.calls.map((c) => c[0] as string);

  it("skips the .mcmeta request when the directory listing lacks it (no 404 spam)", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/_list.json")
        ? new Response(JSON.stringify({ files: ["furnace_top.png"] }), { status: 200 })
        : new Response("nope", { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const meta = await loadTextureMeta(source, "block/furnace_top", new AssetCache());
    expect(meta).toBeNull();
    expect(urls(fetchMock).some((u) => u.endsWith(".png.mcmeta"))).toBe(false);
  });

  it("loads the .mcmeta when the listing includes it", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/_list.json"))
        return new Response(JSON.stringify({ files: ["water_still.png.mcmeta"] }), { status: 200 });
      if (url.endsWith(".png.mcmeta"))
        return new Response(JSON.stringify({ animation: { frametime: 2 } }), { status: 200 });
      return new Response("nope", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const meta = await loadTextureMeta(source, "block/water_still", new AssetCache());
    expect(meta?.animation?.frametime).toBe(2);
  });

  it("falls back to probing .mcmeta when the source exposes no listing", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/_list.json")) return new Response("nope", { status: 404 });
      if (url.endsWith(".png.mcmeta"))
        return new Response(JSON.stringify({ animation: {} }), { status: 200 });
      return new Response("nope", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const meta = await loadTextureMeta(source, "block/lava_still", new AssetCache());
    expect(meta?.animation).toBeDefined();
    expect(urls(fetchMock).some((u) => u.endsWith(".png.mcmeta"))).toBe(true);
  });
});
