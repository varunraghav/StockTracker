/**
 * polygon-cache.ts
 *
 * Simple in-memory TTL cache for Polygon API responses.
 * Shared across all /api/polygon/* routes within the same serverless instance.
 */

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

class TtlCache {
  private store = new Map<string, CacheEntry<unknown>>();

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.data as T;
  }

  set<T>(key: string, data: T, ttlMs: number): void {
    this.store.set(key, { data, expiresAt: Date.now() + ttlMs });
  }
}

export const polygonCache = new TtlCache();

export const TTL = {
  TICKER_DETAILS: 7 * 24 * 60 * 60 * 1000,  // 7 days
  PREVIOUS_CLOSE: 60 * 60 * 1000,            // 1 hour
  AGGREGATES: 24 * 60 * 60 * 1000,           // 24 hours
  GROUPED_DAILY: 24 * 60 * 60 * 1000,        // 24 hours
};
