// src/assets/jarSource.ts
// Fetch individual .class files out of Mojang's official client.jar at runtime, with HTTP range
// requests, so only the handful of block-entity classes we need are downloaded (tens of KB, not the
// 39 MB jar) and MineRender never bundles Mojang's code. The jar host (piston-data.mojang.com) sends
// `access-control-allow-origin: *` and `accept-ranges: bytes`, and entries are inflated natively via
// DecompressionStream. Resolution of the jar URL goes through Mojang's version manifest.

import { findCentralDirectory, parseCentralDirectory, localDataOffset, type ZipEntry } from "./zip";
import { indexedDbCache, type ClassCache } from "./jarCache";

const MANIFEST = "https://launchermeta.mojang.com/mc/game/version_manifest_v2.json";

/**
 * Resolve a Minecraft version id → its client.jar download URL AND size via Mojang's version manifest.
 * The size is needed because browsers can't use suffix ranges (`bytes=-N`) against this CDN and can't
 * read `Content-Range` (not CORS-exposed) — so the jar tail is fetched with an explicit range instead.
 */
export async function resolveClientJar(version: string): Promise<{ url: string; size: number }> {
  const manifest = (await (await fetch(MANIFEST)).json()) as {
    versions: { id: string; url: string }[];
  };
  const entry = manifest.versions.find((v) => v.id === version);
  if (!entry) throw new Error(`version ${version} not in Mojang manifest`);
  const meta = (await (await fetch(entry.url)).json()) as {
    downloads: { client: { url: string; size: number } };
  };
  return { url: meta.downloads.client.url, size: meta.downloads.client.size };
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  // Feed the bytes through DecompressionStream directly (no Blob — its .stream() isn't universal).
  // The cast only sidesteps TS 5.7's stricter Uint8Array<ArrayBufferLike> generic; it's a valid chunk.
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  void writer.write(data as Uint8Array<ArrayBuffer>).then(() => writer.close());
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}

/**
 * Reads .class entries from a remote jar by range request. The central directory is fetched once
 * (lazily); each class is fetched + inflated on demand, memoised in memory for the session and
 * persisted to `cache` (IndexedDB by default) so later visits skip the network entirely.
 */
export class JarSource {
  private directory: Map<string, ZipEntry> | null = null;
  private readonly memory = new Map<string, Promise<Uint8Array>>();

  constructor(
    private readonly jarUrl: string,
    private readonly fileSize: number,
    private readonly cache: ClassCache = indexedDbCache,
  ) {}

  private async range(start: number, end: number): Promise<Uint8Array> {
    const res = await fetch(this.jarUrl, { headers: { Range: `bytes=${start}-${end}` } });
    if (!res.ok && res.status !== 206)
      throw new Error(`jar range ${start}-${end}: HTTP ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  private async loadDirectory(): Promise<Map<string, ZipEntry>> {
    // Explicit tail range (no suffix range / no Content-Range needed; both are blocked in browsers).
    const tailLen = Math.min(65536, this.fileSize);
    const tailStart = this.fileSize - tailLen;
    const tail = await this.range(tailStart, this.fileSize - 1);
    const cd = findCentralDirectory(tail);
    // The central directory may start before the tail we grabbed; fetch it precisely if so.
    const cdBytes =
      cd.offset >= tailStart
        ? tail.subarray(cd.offset - tailStart)
        : await this.range(cd.offset, cd.offset + cd.size - 1);
    return parseCentralDirectory(cdBytes);
  }

  /** The inflated bytes of a class (e.g. "net/minecraft/client/.../ChestModel.class"). */
  async classBytes(path: string): Promise<Uint8Array> {
    const hit = this.memory.get(path);
    if (hit) return hit;
    const key = `${this.jarUrl}::${path}`;
    const load = (async () => {
      const cached = await this.cache.get(key);
      if (cached) return cached; // persisted from an earlier visit — no network at all
      this.directory ??= await this.loadDirectory();
      const entry = this.directory.get(path);
      if (!entry) throw new Error(`not found in jar: ${path}`);
      const header = await this.range(entry.localOffset, entry.localOffset + 256);
      const dataStart = localDataOffset(header, entry.localOffset);
      const compressed = await this.range(dataStart, dataStart + entry.compressedSize - 1);
      const bytes = entry.method === 0 ? compressed : await inflateRaw(compressed);
      void this.cache.set(key, bytes);
      return bytes;
    })();
    this.memory.set(path, load);
    return load;
  }
}
