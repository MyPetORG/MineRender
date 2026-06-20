export class AssetCache {
  private readonly entries = new Map<string, Promise<unknown>>();

  get<T>(key: string, factory: () => Promise<T>): Promise<T> {
    const existing = this.entries.get(key);
    if (existing) return existing as Promise<T>;
    const promise = factory().catch((err) => {
      // Don't cache failures — allow retry.
      this.entries.delete(key);
      throw err;
    });
    this.entries.set(key, promise);
    return promise;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  clear(): void {
    this.entries.clear();
  }
}
