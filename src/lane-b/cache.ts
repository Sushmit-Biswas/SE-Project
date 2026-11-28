export class PublicCache<T> {
  private readonly entries = new Map<string, { value: T; expires: number }>();
  constructor(
    private readonly capacity = 500,
    private readonly ttl = 900_000,
    private readonly now = Date.now,
  ) {
    if (!Number.isInteger(capacity) || capacity < 1 || ttl <= 0)
      throw new Error("Invalid cache bounds");
  }
  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    if (entry.expires <= this.now()) return undefined;
    this.entries.set(key, entry);
    return structuredClone(entry.value);
  }
  put(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { value: structuredClone(value), expires: this.now() + this.ttl });
    while (this.entries.size > this.capacity) {
      const first = this.entries.keys().next().value;
      if (first !== undefined) this.entries.delete(first);
    }
  }
  clear(): void {
    this.entries.clear();
  }
}
