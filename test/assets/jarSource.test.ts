import { describe, it, expect, afterEach } from "vitest";
import { JarSource } from "../../src/assets/jarSource";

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

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("JarSource — range fetch + inflate (mocked network)", () => {
  it("reads + inflates a zip entry using explicit ranges (no suffix range / Content-Range)", async () => {
    const zip = fromB64(TEST_ZIP_B64);
    const ranges: string[] = [];
    globalThis.fetch = (async (_url: string, opts?: { headers?: { Range?: string } }) => {
      const range = opts?.headers?.Range ?? "";
      ranges.push(range);
      const m = range.match(/bytes=(\d+)-(\d+)/);
      const slice = m ? zip.subarray(Number(m[1]), Number(m[2]) + 1) : zip;
      return new Response(slice as BodyInit, { status: 206 });
    }) as typeof fetch;

    const jar = new JarSource("https://example.test/test.jar", zip.length);
    const bytes = await jar.classBytes("greeting.txt");
    expect(new TextDecoder().decode(bytes)).toBe("hello hello hello hello hello hello hello hello world\n");
    // It must never use a suffix range (browsers/this CDN reject them).
    expect(ranges.every((r) => !r.includes("bytes=-"))).toBe(true);
  });
});
