import type { NextFunction, Request, Response } from 'express';
import { getCache } from '../config/cache';

const IDEMPOTENCY_TTL_SECONDS = 60 * 10; // 10 minutes

/**
 * Optional Idempotency-Key support for POST mutations.
 * Prevents duplicate task/comment creation when mobile/flaky networks retry a request.
 */
export function idempotencyMiddleware() {
  return async (req: Request, res: Response, next: NextFunction) => {
    const rawKey = req.header('idempotency-key');
    if (!rawKey || !req.authUser?.id) return next();
    if (!/^[a-zA-Z0-9_-]{8,128}$/.test(rawKey)) return next();

    const cacheKey = `idem:${req.authUser.id}:${req.method}:${req.originalUrl}:${rawKey}`;
    const cache = getCache();

    try {
      const existing = await cache.get(cacheKey);
      if (existing) {
        const parsed = JSON.parse(existing) as { status: number; body: unknown };
        res.setHeader('X-Idempotent-Replayed', 'true');
        return res.status(parsed.status).json(parsed.body);
      }

      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          void cache.set(cacheKey, JSON.stringify({ status: res.statusCode, body }), IDEMPOTENCY_TTL_SECONDS);
        }
        return originalJson(body);
      }) as Response['json'];

      next();
    } catch {
      next();
    }
  };
}
