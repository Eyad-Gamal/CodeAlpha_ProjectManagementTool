import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

export interface CacheClient {
  readonly mode: 'redis' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(...keys: string[]): Promise<void>;
  delByPrefix(prefix: string): Promise<void>;
  incr(key: string, ttlSeconds: number): Promise<number>;
  incrementWindow(key: string, windowSeconds: number): Promise<{ count: number; resetAt: number }>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

/**
 * Bounded In-Memory LRU Store fallback for local dev/testing when Redis isn't running.
 */
class MemoryCacheStore implements CacheClient {
  readonly mode = 'memory' as const;
  private readonly maxEntries = 10_000;
  private store = new Map<string, { value: string; expiresAt: number }>();
  private rateStore = new Map<string, { count: number; resetAt: number }>();

  private evictIfNeeded() {
    if (this.store.size <= this.maxEntries) return;
    const now = Date.now();
    for (const [k, v] of this.store) {
      if (v.expiresAt <= now) this.store.delete(k);
    }
    while (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (!oldestKey) break;
      this.store.delete(oldestKey);
    }
  }

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    this.store.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
    this.evictIfNeeded();
  }

  async del(...keys: string[]): Promise<void> {
    for (const k of keys) this.store.delete(k);
  }

  async delByPrefix(prefix: string): Promise<void> {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) this.store.delete(key);
    }
  }

  async incr(key: string, ttlSeconds: number): Promise<number> {
    const current = await this.get(key);
    const next = (current ? Number(current) : 0) + 1;
    await this.set(key, String(next), ttlSeconds);
    return next;
  }

  async incrementWindow(key: string, windowSeconds: number): Promise<{ count: number; resetAt: number }> {
    const now = Date.now();
    const existing = this.rateStore.get(key);
    if (!existing || existing.resetAt <= now) {
      const resetAt = now + windowSeconds * 1000;
      this.rateStore.set(key, { count: 1, resetAt });
      return { count: 1, resetAt };
    }
    existing.count += 1;
    return { count: existing.count, resetAt: existing.resetAt };
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    this.store.clear();
    this.rateStore.clear();
  }
}

class RedisCacheStore implements CacheClient {
  readonly mode = 'redis' as const;
  constructor(private readonly client: Redis) {}

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.client.set(key, value, 'EX', ttlSeconds);
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await this.client.del(...keys);
  }

  async delByPrefix(prefix: string): Promise<void> {
    let cursor = '0';
    do {
      const [nextCursor, keys] = await this.client.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
      cursor = nextCursor;
      if (keys.length > 0) {
        await this.client.del(...keys);
      }
    } while (cursor !== '0');
  }

  async incr(key: string, ttlSeconds: number): Promise<number> {
    const next = await this.client.incr(key);
    await this.client.expire(key, ttlSeconds);
    return next;
  }

  async incrementWindow(key: string, windowSeconds: number): Promise<{ count: number; resetAt: number }> {
    const multi = this.client.multi();
    multi.incr(key);
    multi.pttl(key);
    const results = await multi.exec();
    const count = Number(results?.[0]?.[1] ?? 1);
    let pttl = Number(results?.[1]?.[1] ?? -1);
    if (pttl < 0) {
      await this.client.pexpire(key, windowSeconds * 1000);
      pttl = windowSeconds * 1000;
    }
    return { count, resetAt: Date.now() + pttl };
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.client.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.client.quit();
  }
}

let activeCache: CacheClient = new MemoryCacheStore();
let redisRawClient: Redis | null = null;

export async function initCache(): Promise<CacheClient> {
  if (!env.REDIS_URL) {
    logger.info('REDIS_URL not set; using bounded in-memory LRU cache & rate-limit store');
    activeCache = new MemoryCacheStore();
    return activeCache;
  }

  try {
    const client = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 2,
      connectTimeout: 2500,
      lazyConnect: true,
    });
    await client.connect();
    await client.ping();
    redisRawClient = client;
    activeCache = new RedisCacheStore(client);
    logger.info('Connected to Redis for distributed caching & rate limiting');
    return activeCache;
  } catch (err) {
    logger.warn({ err }, 'Redis unreachable; falling back to bounded in-memory LRU store');
    activeCache = new MemoryCacheStore();
    return activeCache;
  }
}

export function getCache(): CacheClient {
  return activeCache;
}

export function getRedisClient(): Redis | null {
  return redisRawClient;
}
