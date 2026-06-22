import type { AssetSource } from "./source";
import { normalizeName } from "./source";
import { AssetCache } from "./cache";
import { AssetLoadError } from "./errors";
import type { ModelJson } from "../formats/model";
import type { BlockStateJson } from "../formats/blockstate";

export { AssetLoadError };

async function fetchOrThrow(url: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new AssetLoadError(url, undefined, `Network error loading ${url}`);
  }
  if (!res.ok) throw new AssetLoadError(url, res.status);
  return res;
}

export function loadJson<T>(source: AssetSource, path: string, cache?: AssetCache): Promise<T> {
  const url = source.resolve(path);
  const run = async () => (await fetchOrThrow(url)).json() as Promise<T>;
  return cache ? cache.get(`json:${url}`, run) : run();
}

export function loadModelJson(
  source: AssetSource,
  name: string,
  cache?: AssetCache,
): Promise<ModelJson> {
  return loadJson<ModelJson>(source, `/assets/minecraft/models/${normalizeName(name)}.json`, cache);
}

export function loadBlockState(
  source: AssetSource,
  name: string,
  cache?: AssetCache,
): Promise<BlockStateJson> {
  return loadJson<BlockStateJson>(
    source,
    `/assets/minecraft/blockstates/${normalizeName(name)}.json`,
    cache,
  );
}

export function loadImage(
  source: AssetSource,
  path: string,
  cache?: AssetCache,
): Promise<ImageBitmap> {
  const url = source.resolve(path);
  // imageOrientation: "flipY" — THREE.Texture ignores `.flipY` for ImageBitmap sources,
  // so bake the flip in here to match Three's default (flipY:true) convention that the
  // renderer UV code assumes. Without it every texture renders vertically misoriented.
  const run = async () =>
    createImageBitmap(await (await fetchOrThrow(url)).blob(), { imageOrientation: "flipY" });
  return cache ? cache.get(`img:${url}`, run) : run();
}

export function loadTextureImage(
  source: AssetSource,
  name: string,
  cache?: AssetCache,
): Promise<ImageBitmap> {
  return loadImage(source, `/assets/minecraft/textures/${normalizeName(name)}.png`, cache);
}

export interface TextureAnimation {
  /** Default ticks per frame (1 tick = 50ms). */
  frametime?: number;
  /** Explicit frame order; entries are a frame index or {index, time}. Defaults to 0..N-1. */
  frames?: Array<number | { index: number; time: number }>;
  interpolate?: boolean;
}
export interface TextureMeta {
  animation?: TextureAnimation;
}

/**
 * Directory listing (mcasset.cloud ships a `_list.json` of filenames per directory). Cached so each
 * directory is fetched once. Returns the set of filenames, or null when the source exposes no
 * listing (then callers fall back to probing the file directly).
 */
async function loadDirListing(
  source: AssetSource,
  dirPath: string,
  cache: AssetCache,
): Promise<Set<string> | null> {
  try {
    const data = await loadJson<{ files?: string[] } | string[]>(
      source,
      `${dirPath}/_list.json`,
      cache,
    );
    const files = Array.isArray(data) ? data : (data.files ?? []);
    return new Set(files);
  } catch {
    return null;
  }
}

/** Load a texture's `.png.mcmeta` (animation metadata), or null if the texture has none. */
export async function loadTextureMeta(
  source: AssetSource,
  name: string,
  cache?: AssetCache,
): Promise<TextureMeta | null> {
  const path = `/assets/minecraft/textures/${normalizeName(name)}.png.mcmeta`;
  // The overwhelming majority of textures aren't animated. When the source exposes a directory
  // listing, consult it first and skip the request entirely for textures with no `.mcmeta` — this
  // avoids a guaranteed 404 per texture (hundreds of them) when rendering against the CDN.
  if (cache) {
    const slash = path.lastIndexOf("/");
    const listing = await loadDirListing(source, path.slice(0, slash), cache);
    if (listing && !listing.has(path.slice(slash + 1))) return null;
  }
  try {
    return await loadJson<TextureMeta>(source, path, cache);
  } catch {
    return null; // no .mcmeta → not animated
  }
}
