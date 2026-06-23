// src/assets/zip.ts
// Minimal ZIP central-directory reader — enough to locate and slice individual entries out of a
// remote .jar with HTTP range requests, without downloading the whole archive. Pure (no fetch); the
// fetching/inflation lives in jarSource.ts. The Minecraft client.jar is a normal (non-ZIP64) zip.

const EOCD_SIG = 0x06054b50; // "PK\05\06" end of central directory
const CDH_SIG = 0x02014b50; // "PK\01\02" central directory file header
const LFH_SIG = 0x04034b50; // "PK\03\04" local file header

export interface ZipEntry {
  /** 0 = stored, 8 = deflate. */
  method: number;
  compressedSize: number;
  /** Absolute offset of the entry's local file header in the archive. */
  localOffset: number;
}

/** Locate the End Of Central Directory record in the archive's tail bytes → central dir offset+size. */
export function findCentralDirectory(tail: Uint8Array): { offset: number; size: number } {
  const dv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  for (let i = tail.length - 22; i >= 0; i--) {
    if (dv.getUint32(i, true) === EOCD_SIG) {
      return { size: dv.getUint32(i + 12, true), offset: dv.getUint32(i + 16, true) };
    }
  }
  throw new Error("ZIP: end-of-central-directory record not found");
}

/** Parse a central-directory blob into a map of entry name → { method, compressedSize, localOffset }. */
export function parseCentralDirectory(cd: Uint8Array): Map<string, ZipEntry> {
  const dv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
  const out = new Map<string, ZipEntry>();
  let p = 0;
  while (p + 46 <= cd.length && dv.getUint32(p, true) === CDH_SIG) {
    const method = dv.getUint16(p + 10, true);
    const compressedSize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const localOffset = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(cd.subarray(p + 46, p + 46 + nameLen));
    out.set(name, { method, compressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/**
 * Given the bytes at an entry's local file header (its first ~30+ bytes), return the absolute offset
 * where the entry's (possibly compressed) data begins. The local header's name/extra lengths can
 * differ from the central directory's, so they must be read here.
 */
export function localDataOffset(header: Uint8Array, localOffset: number): number {
  const dv = new DataView(header.buffer, header.byteOffset, header.byteLength);
  if (dv.getUint32(0, true) !== LFH_SIG) throw new Error("ZIP: bad local file header");
  const nameLen = dv.getUint16(26, true);
  const extraLen = dv.getUint16(28, true);
  return localOffset + 30 + nameLen + extraLen;
}
