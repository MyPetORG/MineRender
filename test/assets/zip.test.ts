import { describe, it, expect } from "vitest";
import { findCentralDirectory, parseCentralDirectory, localDataOffset } from "../../src/assets/zip";

// A synthetic zip of OUR OWN two files (greeting.txt, second.txt), deflate-compressed — no Minecraft
// content. Exercises the central-directory + local-header parsing the jar reader relies on.
const TEST_ZIP_B64 =
  "UEsDBBQAAAAIACyR1lyLGN2oEQAAADYAAAAMAAAAZ3JlZXRpbmcudHh0y0jNyclXyCCaLM8vyknhAgBQSwMEFAAAAAgALJHWXHu8wgcaAAAAGwAAAAoAAABzZWNvbmQudHh0K05Nzs9LUUjNKymqVAAyS4CsYoWM1KJULgBQSwECHgMUAAAACAAskdZcixjdqBEAAAA2AAAADAAAAAAAAAABAAAApIEAAAAAZ3JlZXRpbmcudHh0UEsBAh4DFAAAAAgALJHWXHu8wgcaAAAAGwAAAAoAAAAAAAAAAQAAAKSBOwAAAHNlY29uZC50eHRQSwUGAAAAAAIAAgByAAAAfQAAAAAA";

function fromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

describe("zip — central directory reader", () => {
  it("finds the central directory and lists entries with their method", () => {
    const zip = fromB64(TEST_ZIP_B64);
    const cd = findCentralDirectory(zip);
    const entries = parseCentralDirectory(zip.subarray(cd.offset, cd.offset + cd.size));
    expect([...entries.keys()].sort()).toEqual(["greeting.txt", "second.txt"]);
    expect(entries.get("greeting.txt")!.method).toBe(8); // deflate
    expect(entries.get("second.txt")!.compressedSize).toBeGreaterThan(0);
  });

  it("computes an entry's data offset from its local header", () => {
    const zip = fromB64(TEST_ZIP_B64);
    const cd = findCentralDirectory(zip);
    const e = parseCentralDirectory(zip.subarray(cd.offset, cd.offset + cd.size)).get("greeting.txt")!;
    const dataStart = localDataOffset(zip.subarray(e.localOffset, e.localOffset + 256), e.localOffset);
    expect(dataStart).toBeGreaterThan(e.localOffset + 30); // past the 30-byte local header
    expect(dataStart).toBeLessThan(cd.offset); // and before the central directory
  });
});
