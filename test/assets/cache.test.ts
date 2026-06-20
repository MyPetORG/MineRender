import { describe, it, expect, vi } from "vitest";
import { AssetCache } from "../../src/assets/cache";

describe("AssetCache", () => {
  it("dedupes concurrent requests for the same key", async () => {
    const cache = new AssetCache();
    const factory = vi.fn(async () => "value");
    const [a, b] = await Promise.all([
      cache.get("k", factory),
      cache.get("k", factory),
    ]);
    expect(a).toBe("value");
    expect(b).toBe("value");
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("re-runs factory after clear", async () => {
    const cache = new AssetCache();
    const factory = vi.fn(async () => "v");
    await cache.get("k", factory);
    cache.clear();
    await cache.get("k", factory);
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("re-runs factory after a failure (does not cache rejections)", async () => {
    const cache = new AssetCache();
    const factory = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("ok");
    await expect(cache.get("k", factory)).rejects.toThrow("boom");
    await expect(cache.get("k", factory)).resolves.toBe("ok");
    expect(factory).toHaveBeenCalledTimes(2);
  });
});
