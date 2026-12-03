import type { RegisterInput, LoginInput } from '@pmt/shared';
import { prisma } from '../../config/db';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { signAccessToken } from '../../middlewares/auth';
import {
  dummyPasswordVerify,
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../utils/crypto';
import { ConflictError, TooManyRequestsError, UnauthorizedError } from '../../utils/errors';
import { toUserSummary } from '../../utils/mappers';
import { sanitizeUserText } from '../../utils/sanitize';
import { generateUuidV7 } from '../../utils/uuid';

const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MINUTES = 15;

export interface SessionContext {
  ipAddress?: string;
  userAgent?: string;
}

async function issueSessionTokens(
  user: { id: string; email: string; name: string },
  ctx: SessionContext,
  existingFamilyId?: string
) {
  const accessToken = signAccessToken(user);
  const rawRefreshToken = generateOpaqueToken(48);
  const tokenHash = sha256Hex(rawRefreshToken);
  const familyId = existingFamilyId ?? generateUuidV7();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

  await prisma.refreshToken.create({
    data: {
      id: generateUuidV7(),
      userId: user.id,
      familyId,
      tokenHash,
      userAgent: ctx.userAgent?.slice(0, 255) ?? null,
      ipAddress: ctx.ipAddress?.slice(0, 64) ?? null,
      expiresAt,
    },
  });

  return { accessToken, rawRefreshToken, expiresAt };
}

export async function registerUser(input: RegisterInput, ctx: SessionContext) {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: {
      id: generateUuidV7(),
      name: sanitizeUserText(input.name),
      email,
      passwordHash,
      jobTitle: input.jobTitle ? sanitizeUserText(input.jobTitle) : null,
    },
  });

  const tokens = await issueSessionTokens(user, ctx);
  return {
    user: toUserSummary(user),
    accessToken: tokens.accessToken,
    refreshToken: tokens.rawRefreshToken,
  };
}

export async function loginUser(input: LoginInput, ctx: SessionContext) {
  const email = input.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !user.isActive) {
    // Timing equalization prevents email enumeration via response latency
    await dummyPasswordVerify(input.password);
    throw new UnauthorizedError('Invalid email or password');
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    const remainingMin = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
    throw new TooManyRequestsError(
      `Account temporarily locked due to repeated failed attempts. Try again in ${remainingMin} minute(s).`
    );
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    const nextAttempts = user.failedLoginAttempts + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_LOGINS;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: shouldLock ? 0 : nextAttempts,
        lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000) : null,
      },
    });
    if (shouldLock) {
      logger.warn({ userId: user.id, ip: ctx.ipAddress }, 'Security: Account locked after failed login threshold');
    }
    throw new UnauthorizedError('Invalid email or password');
  }

  if (user.failedLoginAttempts > 0 || user.lockedUntil) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
  }

  const tokens = await issueSessionTokens(user, ctx);
  return {
    user: toUserSummary(user),
    accessToken: tokens.accessToken,
    refreshToken: tokens.rawRefreshToken,
  };
}

/**
 * Refresh Token Rotation with Reuse Detection:
 * If a previously rotated/revoked token is replayed, the entire token family is revoked immediately.
 */
export async function rotateRefreshToken(rawToken: string, ctx: SessionContext) {
  const tokenHash = sha256Hex(rawToken);
  const record = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!record) {
    throw new UnauthorizedError('Invalid refresh session');
  }

  // SECURITY: Reuse detection — compromised refresh token replay!
  if (record.isRevoked) {
    await prisma.refreshToken.updateMany({
      where: { familyId: record.familyId },
      data: { isRevoked: true },
    });
    logger.error(
      { userId: record.userId, familyId: record.familyId, ip: ctx.ipAddress },
      'SECURITY ALERT: Refresh token reuse detected — revoked entire session family'
    );
    throw new UnauthorizedError('Session compromised and revoked. Please sign in again.');
  }

  if (record.expiresAt.getTime() <= Date.now() || !record.user.isActive) {
    await prisma.refreshToken.update({
      where: { id: record.id },
      data: { isRevoked: true },
    });
    throw new UnauthorizedError('Refresh session expired');
  }

  // Revoke current token & mint successor inside same family
  await prisma.refreshToken.update({
    where: { id: record.id },
    data: { isRevoked: true },
  });

  const tokens = await issueSessionTokens(record.user, ctx, record.familyId);
  return {
    user: toUserSummary(record.user),
    accessToken: tokens.accessToken,
    refreshToken: tokens.rawRefreshToken,
  };
}

export async function logoutSession(rawToken?: string) {
  if (!rawToken) return;
  const tokenHash = sha256Hex(rawToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash },
    data: { isRevoked: true },
  });
}
