import { Router, type Response } from 'express';
import { loginSchema, registerSchema } from '@pmt/shared';
import { env } from '../../config/env';
import { prisma } from '../../config/db';
import { requireAuth, verifyCookieOrigin } from '../../middlewares/auth';
import { authRateLimit } from '../../middlewares/rateLimit';
import { validate } from '../../middlewares/validate';
import { UnauthorizedError } from '../../utils/errors';
import { toUserSummary } from '../../utils/mappers';
import {
  loginUser,
  logoutSession,
  registerUser,
  rotateRefreshToken,
} from './auth.service';

export const REFRESH_COOKIE_NAME = 'kf_refresh_token';

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE || env.COOKIE_SAME_SITE === 'none',
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE || env.COOKIE_SAME_SITE === 'none',
    sameSite: env.COOKIE_SAME_SITE,
    path: '/api/v1/auth',
  });
}

export const authRouter = Router();

authRouter.post(
  '/register',
  authRateLimit,
  validate({ body: registerSchema }),
  async (req, res, next) => {
    try {
      const result = await registerUser(req.body, {
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      });
      setRefreshCookie(res, result.refreshToken);
      res.status(201).json({
        data: {
          user: result.user,
          accessToken: result.accessToken,
        },
        meta: { requestId: req.requestId },
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  '/login',
  authRateLimit,
  validate({ body: loginSchema }),
  async (req, res, next) => {
    try {
      const result = await loginUser(req.body, {
        ipAddress: req.ip,
        userAgent: req.header('user-agent'),
      });
      setRefreshCookie(res, result.refreshToken);
      res.status(200).json({
        data: {
          user: result.user,
          accessToken: result.accessToken,
        },
        meta: { requestId: req.requestId },
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post('/refresh', verifyCookieOrigin, authRateLimit, async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    if (!rawToken) {
      throw new UnauthorizedError('Missing refresh token cookie');
    }
    const result = await rotateRefreshToken(rawToken, {
      ipAddress: req.ip,
      userAgent: req.header('user-agent'),
    });
    setRefreshCookie(res, result.refreshToken);
    res.status(200).json({
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    clearRefreshCookie(res);
    next(err);
  }
});

authRouter.post('/logout', verifyCookieOrigin, async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await logoutSession(rawToken);
    clearRefreshCookie(res);
    res.status(200).json({
      data: { loggedOut: true },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.authUser!.id },
      select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true },
    });
    if (!user) {
      throw new UnauthorizedError('User not found');
    }
    res.status(200).json({
      data: { user: toUserSummary(user) },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});
