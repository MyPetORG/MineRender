export interface AssetSource {
  readonly root: string;
  resolve(path: string): string;
}

export function normalizeName(name: string): string {
  return name.startsWith("minecraft:") ? name.slice("minecraft:".length) : name;
}

export class McAssetCloudSource implements AssetSource {
  readonly root: string;
  constructor(version = "1.20") {
    this.root = `https://assets.mcasset.cloud/${version}`;
  }
  resolve(path: string): string {
    const p = path.startsWith("/") ? path : `/${path}`;
    return `${this.root}${p}`;
  }
}
