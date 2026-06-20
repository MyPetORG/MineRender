export class AssetLoadError extends Error {
  readonly url: string;
  readonly status?: number;
  constructor(url: string, status?: number, message?: string) {
    super(message ?? `Failed to load asset: ${url}${status ? ` (HTTP ${status})` : ""}`);
    this.name = "AssetLoadError";
    this.url = url;
    this.status = status;
  }
}
