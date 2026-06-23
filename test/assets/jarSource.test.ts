import { describe, it, expect, afterEach } from "vitest";
import { JarSource } from "../../src/assets/jarSource";
import type { ClassCache } from "../../src/assets/jarCache";

// Same synthetic zip as zip.test.ts (our own deflate-compressed files). We mock fetch to serve byte
// ranges of it, exercising JarSource end-to-end (explicit tail range → central directory → entry data
// → inflate) without any network.
const TEST_ZIP_B64 =
  "UEsDBBQAAAAIACyR1lyLGN2oEQAAADYAAAAMAAAAZ3JlZXRpbmcudHh0y0jNyclXyCCaLM8vyknhAgBQSwMEFAAAAAgALJHWXHu8wgcaAAAAGwAAAAoAAABzZWNvbmQudHh0K05Nzs9LUUjNKymqVAAyS4CsYoWM1KJULgBQSwECHgMUAAAACAAskdZcixjdqBEAAAA2AAAADAAAAAAAAAABAAAApIEAAAAAZ3JlZXRpbmcudHh0UEsBAh4DFAAAAAgALJHWXHu8wgcaAAAAGwAAAAoAAAAAAAAAAQAAAKSBOwAAAHNlY29uZC50eHRQSwUGAAAAAAIAAgByAAAAfQAAAAAA";

function fromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** In-memory ClassCache for tests (stands in for the IndexedDB-backed default). */
function fakeCache(): ClassCache & { store: Map<string, Uint8Array> } {
  const store = new Map<string, Uint8Array>();
  return { store, get: async (k) => store.get(k), set: async (k, v) => void store.set(k, v) };
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function mockZipFetch(zip: Uint8Array, ranges: string[]): void {
  globalThis.fetch = (async (_url: string, opts?: { headers?: { Range?: string } }) => {
    const range = opts?.headers?.Range ?? "";
    ranges.push(range);
    const m = range.match(/bytes=(\d+)-(\d+)/);
    const slice = m ? zip.subarray(Number(m[1]), Number(m[2]) + 1) : zip;
    return new Response(slice as BodyInit, { status: 206 });
  }) as typeof fetch;
}

describe("JarSource — range fetch + inflate (mocked network)", () => {
  it("reads + inflates a zip entry using explicit ranges, then persists it to the cache", async () => {
    const zip = fromB64(TEST_ZIP_B64);
    const ranges: string[] = [];
    mockZipFetch(zip, ranges);
    const cache = fakeCache();

    const jar = new JarSource("https://example.test/test.jar", zip.length, cache);
    const bytes = await jar.classBytes("greeting.txt");
    expect(new TextDecoder().decode(bytes)).toBe("hello hello hello hello hello hello hello hello world\n");
    // Never a suffix range (browsers/this CDN reject them).
    expect(ranges.every((r) => !r.includes("bytes=-"))).toBe(true);
    // The inflated class is now persisted, keyed by jar url + path.
    expect(cache.store.has("https://example.test/test.jar::greeting.txt")).toBe(true);
  });

  it("serves a cached class from the persistent cache with no network at all", async () => {
    const ranges: string[] = [];
    mockZipFetch(new Uint8Array(0), ranges); // any fetch would push to ranges
    const cache = fakeCache();
    const payload = new TextEncoder().encode("cached bytes");
    cache.store.set("https://example.test/test.jar::greeting.txt", payload);

    const jar = new JarSource("https://example.test/test.jar", 999, cache);
    const bytes = await jar.classBytes("greeting.txt");
    expect(new TextDecoder().decode(bytes)).toBe("cached bytes");
    expect(ranges).toHaveLength(0); // cache hit → no range requests
  });

  it("tolerates a CDN that ignores Range and returns 200 + the whole file", async () => {
    const zip = fromB64(TEST_ZIP_B64);
    let fetches = 0;
    // Every request ignores Range and returns the entire archive with status 200.
    globalThis.fetch = (async () => {
      fetches++;
      return new Response(zip as BodyInit, { status: 200 });
    }) as typeof fetch;

    const jar = new JarSource("https://example.test/test.jar", zip.length, fakeCache());
    const bytes = await jar.classBytes("greeting.txt");
    expect(new TextDecoder().decode(bytes)).toBe("hello hello hello hello hello hello hello hello world\n");
    // The full body is kept after the first 200; every later slice is served from memory.
    expect(fetches).toBe(1);
  });
});
