import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  name: string;
  type: 'access';
}

export function signAccessToken(user: { id: string; email: string; name: string }): string {
  const payload: AccessTokenPayload = {
    sub: user.id,
    email: user.email,
    name: user.name,
    type: 'access',
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_ACCESS_TTL_SECONDS,
    issuer: 'kanbanflow-api',
    audience: 'kanbanflow-client',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    algorithms: ['HS256'],
    issuer: 'kanbanflow-api',
    audience: 'kanbanflow-client',
  }) as AccessTokenPayload;

  if (!decoded || decoded.type !== 'access' || !decoded.sub) {
    throw new UnauthorizedError('Invalid access token');
  }
  return decoded;
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Missing or invalid Authorization header'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new UnauthorizedError('Empty bearer token'));
  }

  try {
    const payload = verifyAccessToken(token);
    req.authUser = {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
    };
    next();
  } catch {
    return next(new UnauthorizedError('Access token is invalid or expired'));
  }
}

/**
 * Defense-in-depth CSRF protection for cookie-authenticated endpoints (/auth/refresh, /auth/logout).
 * Verifies Origin/Referer against the strict CORS whitelist when present in browser requests.
 */
export function verifyCookieOrigin(req: Request, _res: Response, next: NextFunction) {
  const origin = req.header('origin');
  if (origin && !env.CORS_ORIGINS.includes(origin)) {
    return next(new ForbiddenError('Untrusted request origin'));
  }
  next();
}
