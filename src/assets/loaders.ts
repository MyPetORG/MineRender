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
