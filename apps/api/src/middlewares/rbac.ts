import type { NextFunction, Request, Response } from 'express';
import { hasPermission, type Permission, type ProjectRole } from '@pmt/shared';
import { prisma } from '../config/db';
import { getCache } from '../config/cache';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

const RBAC_CACHE_TTL_SECONDS = 300; // 5 minutes with instant invalidation on role change/removal

function membershipCacheKey(projectId: string, userId: string): string {
  return `rbac:p:${projectId}:u:${userId}`;
}

export async function resolveProjectRole(
  projectId: string,
  userId: string
): Promise<ProjectRole | null> {
  const cache = getCache();
  const key = membershipCacheKey(projectId, userId);

  const cached = await cache.get(key);
  if (cached === '__NONE__') return null;
  if (cached) return cached as ProjectRole;

  const member = await prisma.projectMember.findUnique({
    where: {
      projectId_userId: { projectId, userId },
    },
    select: { role: true },
  });

  if (!member) {
    await cache.set(key, '__NONE__', 60);
    return null;
  }

  await cache.set(key, member.role, RBAC_CACHE_TTL_SECONDS);
  return member.role as ProjectRole;
}

export async function invalidateMembershipCache(projectId: string, userId?: string): Promise<void> {
  const cache = getCache();
  if (userId) {
    await cache.del(membershipCacheKey(projectId, userId));
  } else {
    await cache.delByPrefix(`rbac:p:${projectId}:`);
  }
}

/**
 * Enforces both membership (anti-IDOR / anti-BOLA) and RBAC permission on :projectId routes.
 */
export function requireProjectPermission(permission: Permission) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const userId = req.authUser?.id;
      if (!userId) {
        return next(new UnauthorizedError());
      }

      const projectId = String(req.params.projectId ?? '');
      if (!projectId) {
        return next(new ForbiddenError('Project scope is required'));
      }

      const role = await resolveProjectRole(projectId, userId);
      if (!role) {
        // Uniform 403 prevents leaking whether a foreign projectId exists
        return next(new ForbiddenError('You do not have access to this project'));
      }

      if (!hasPermission(role, permission)) {
        return next(
          new ForbiddenError(`Role "${role}" is not permitted to perform "${permission}"`)
        );
      }

      req.projectRole = role;
      next();
    } catch (err) {
      next(err);
    }
  };
}
