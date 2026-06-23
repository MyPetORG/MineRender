// src/assets/jarSource.ts
// Fetch individual .class files out of Mojang's official client.jar at runtime, with HTTP range
// requests, so only the handful of block-entity classes we need are downloaded (tens of KB, not the
// 39 MB jar) and MineRender never bundles Mojang's code. The jar host (piston-data.mojang.com) sends
// `access-control-allow-origin: *` and `accept-ranges: bytes`, and entries are inflated natively via
// DecompressionStream. Resolution of the jar URL goes through Mojang's version manifest.

import { findCentralDirectory, parseCentralDirectory, localDataOffset, type ZipEntry } from "./zip";

const MANIFEST = "https://launchermeta.mojang.com/mc/game/version_manifest_v2.json";

/** Resolve a Minecraft version id → its client.jar download URL via Mojang's version manifest. */
export async function resolveClientJarUrl(version: string): Promise<string> {
  const manifest = (await (await fetch(MANIFEST)).json()) as {
    versions: { id: string; url: string }[];
  };
  const entry = manifest.versions.find((v) => v.id === version);
  if (!entry) throw new Error(`version ${version} not in Mojang manifest`);
  const meta = (await (await fetch(entry.url)).json()) as {
    downloads: { client: { url: string } };
  };
  return meta.downloads.client.url;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  // `data as BlobPart`: a Uint8Array is a valid BlobPart at runtime; the cast only sidesteps TS 5.7's
  // stricter Uint8Array<ArrayBufferLike> generic.
  const blob = new Blob([data as BlobPart]);
  const stream = blob.stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Reads .class entries from a remote jar by range request. The central directory is fetched once
 * (lazily) and cached; each class is fetched + inflated on demand and cached in memory. (Persistent
 * caching across sessions is a later layer.)
 */
export class JarSource {
  private directory: Map<string, ZipEntry> | null = null;
  private readonly cache = new Map<string, Promise<Uint8Array>>();

  constructor(private readonly jarUrl: string) {}

  private async range(start: number, end: number): Promise<Uint8Array> {
    const res = await fetch(this.jarUrl, { headers: { Range: `bytes=${start}-${end}` } });
    if (!res.ok && res.status !== 206)
      throw new Error(`jar range ${start}-${end}: HTTP ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  private async loadDirectory(): Promise<Map<string, ZipEntry>> {
    // Suffix range grabs the tail (EOCD + most central directories) and reveals the total size.
    const res = await fetch(this.jarUrl, { headers: { Range: "bytes=-65536" } });
    const tail = new Uint8Array(await res.arrayBuffer());
    const total = Number(res.headers.get("content-range")?.split("/")[1] ?? 0);
    const cd = findCentralDirectory(tail);
    // The central directory may be larger than the tail we grabbed; fetch it precisely.
    const cdBytes =
      total && cd.offset >= total - tail.length
        ? tail.subarray(cd.offset - (total - tail.length))
        : await this.range(cd.offset, cd.offset + cd.size - 1);
    return parseCentralDirectory(cdBytes);
  }

  /** The inflated bytes of a class (e.g. "net/minecraft/client/.../ChestModel.class"). */
  async classBytes(path: string): Promise<Uint8Array> {
    const hit = this.cache.get(path);
    if (hit) return hit;
    const load = (async () => {
      this.directory ??= await this.loadDirectory();
      const entry = this.directory.get(path);
      if (!entry) throw new Error(`not found in jar: ${path}`);
      const header = await this.range(entry.localOffset, entry.localOffset + 256);
      const dataStart = localDataOffset(header, entry.localOffset);
      const compressed = await this.range(dataStart, dataStart + entry.compressedSize - 1);
      return entry.method === 0 ? compressed : inflateRaw(compressed);
    })();
    this.cache.set(path, load);
    return load;
  }
}
