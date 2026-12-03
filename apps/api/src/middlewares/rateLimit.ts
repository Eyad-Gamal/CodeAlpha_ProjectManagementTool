import type { NextFunction, Request, Response } from 'express';
import { getCache } from '../config/cache';
import { env } from '../config/env';
import { TooManyRequestsError } from '../utils/errors';

interface RateLimitOptions {
  tier: string;
  maxRequests: number;
  windowSeconds: number;
  keyGenerator?: (req: Request) => string;
}

export function createRateLimiter(options: RateLimitOptions) {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Allow higher ceiling in test unless explicitly testing rate limit
    const max =
      env.NODE_ENV === 'test' && req.header('x-test-enforce-ratelimit') !== 'true'
        ? options.maxRequests * 50
        : options.maxRequests;

    try {
      const identity =
        options.keyGenerator?.(req) ??
        (req.authUser?.id ? `u:${req.authUser.id}` : `ip:${req.ip || 'unknown'}`);
      const key = `rl:${options.tier}:${identity}`;

      const { count, resetAt } = await getCache().incrementWindow(key, options.windowSeconds);
      const remaining = Math.max(0, max - count);
      const resetSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));

      res.setHeader('RateLimit-Limit', String(max));
      res.setHeader('RateLimit-Remaining', String(remaining));
      res.setHeader('RateLimit-Reset', String(resetSeconds));

      if (count > max) {
        res.setHeader('Retry-After', String(resetSeconds));
        return next(new TooManyRequestsError());
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const authRateLimit = createRateLimiter({
  tier: 'auth',
  maxRequests: 10,
  windowSeconds: 15 * 60,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return `ip:${req.ip || 'unknown'}:${email}`;
  },
});

export const writeRateLimit = createRateLimiter({
  tier: 'write',
  maxRequests: 60,
  windowSeconds: 60,
});

export const readRateLimit = createRateLimiter({
  tier: 'read',
  maxRequests: 200,
  windowSeconds: 60,
});

export const uploadRateLimit = createRateLimiter({
  tier: 'upload',
  maxRequests: 15,
  windowSeconds: 10 * 60,
});
