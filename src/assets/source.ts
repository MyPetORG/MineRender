export interface AssetSource {
  readonly root: string;
  resolve(path: string): string;
}

/** The Minecraft version whose assets the renderer pulls from assets.mcasset.cloud by default. */
export const MC_VERSION = "26.2";

export function normalizeName(name: string): string {
  return name.startsWith("minecraft:") ? name.slice("minecraft:".length) : name;
}

export class McAssetCloudSource implements AssetSource {
  readonly root: string;
  constructor(version = MC_VERSION) {
    this.root = `https://assets.mcasset.cloud/${version}`;
  }
  resolve(path: string): string {
    const p = path.startsWith("/") ? path : `/${path}`;
    return `${this.root}${p}`;
  }
}
