// test/assets/loaders.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { loadJson, AssetLoadError } from "../../src/assets/loaders";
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
