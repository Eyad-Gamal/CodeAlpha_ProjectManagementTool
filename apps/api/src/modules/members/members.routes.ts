import { Router } from 'express';
import { z } from 'zod';
import {
  addMemberSchema,
  canManageTargetMember,
  updateMemberRoleSchema,
  uuidSchema,
  type ProjectRole,
} from '@pmt/shared';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middlewares/auth';
import { writeRateLimit } from '../../middlewares/rateLimit';
import { invalidateMembershipCache, requireProjectPermission } from '../../middlewares/rbac';
import { validate } from '../../middlewares/validate';
import { emitToProject, revokeUserFromProjectRoom } from '../../realtime/socket';
import { bumpBoardVersion } from '../../utils/boardCache';
import { ConflictError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { createAndEmitNotification, recordActivity, toUserSummary } from '../../utils/mappers';
import { generateUuidV7 } from '../../utils/uuid';

const projectParams = z.object({ projectId: uuidSchema }).strict();
const memberParams = z.object({ projectId: uuidSchema, userId: uuidSchema }).strict();

export const membersRouter = Router({ mergeParams: true });
membersRouter.use(requireAuth);

membersRouter.post(
  '/',
  writeRateLimit,
  validate({ params: projectParams, body: addMemberSchema }),
  requireProjectPermission('member:invite'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const { email, role } = req.body as { email: string; role: 'admin' | 'member' | 'viewer' };

      // Only project owners can invite admins (Anti-BFLA)
      if (role === 'admin' && req.projectRole !== 'owner') {
        throw new ForbiddenError('Only the project owner can assign the admin role');
      }

      const targetUser = await prisma.user.findUnique({
        where: { email: email.trim().toLowerCase() },
        select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true, isActive: true },
      });

      if (!targetUser || !targetUser.isActive) {
        throw new NotFoundError('No active user account found with that email');
      }

      const existing = await prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId: targetUser.id } },
      });
      if (existing) {
        throw new ConflictError('User is already a member of this project');
      }

      const project = await prisma.project.findUnique({
        where: { id: projectId },
        select: { name: true },
      });

      const membership = await prisma.projectMember.create({
        data: {
          id: generateUuidV7(),
          projectId,
          userId: targetUser.id,
          role,
        },
      });

      await invalidateMembershipCache(projectId, targetUser.id);
      await bumpBoardVersion(projectId);
      await recordActivity({
        projectId,
        actorId: req.authUser!.id,
        actionType: 'member_added',
        metadata: { targetUserId: targetUser.id, targetName: targetUser.name, role },
      });

      const memberDto = {
        id: membership.id,
        userId: membership.userId,
        role: membership.role as ProjectRole,
        joinedAt: membership.joinedAt.toISOString(),
        user: toUserSummary(targetUser),
      };

      emitToProject(projectId, 'member_added', memberDto);
      await createAndEmitNotification({
        userId: targetUser.id,
        projectId,
        type: 'project_invite',
        payload: {
          projectId,
          projectName: project?.name ?? 'Project',
          role,
          invitedBy: req.authUser!.name,
        },
      });

      res.status(201).json({ data: memberDto, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

membersRouter.patch(
  '/:userId',
  writeRateLimit,
  validate({ params: memberParams, body: updateMemberRoleSchema }),
  requireProjectPermission('member:update_role'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const userId = String(req.params.userId);
      const { role: newRole } = req.body as { role: 'admin' | 'member' | 'viewer' };

      const target = await prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId } },
      });
      if (!target) {
        throw new NotFoundError('Project member not found');
      }

      if (!canManageTargetMember(req.projectRole!, target.role as ProjectRole, newRole)) {
        throw new ForbiddenError('Cannot modify this member or escalate to that role');
      }

      const updated = await prisma.projectMember.update({
        where: { id: target.id },
        data: { role: newRole },
      });

      await invalidateMembershipCache(projectId, userId);
      await bumpBoardVersion(projectId);
      await recordActivity({
        projectId,
        actorId: req.authUser!.id,
        actionType: 'member_role_updated',
        metadata: { targetUserId: userId, oldRole: target.role, newRole },
      });

      emitToProject(projectId, 'member_updated', { userId, role: newRole });

      res.json({
        data: { id: updated.id, userId: updated.userId, role: updated.role },
        meta: { requestId: req.requestId },
      });
    } catch (err) {
      next(err);
    }
  }
);

membersRouter.delete(
  '/:userId',
  writeRateLimit,
  validate({ params: memberParams }),
  requireProjectPermission('member:remove'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const userId = String(req.params.userId);

      const target = await prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId } },
      });
      if (!target) {
        throw new NotFoundError('Project member not found');
      }

      if (!canManageTargetMember(req.projectRole!, target.role as ProjectRole)) {
        throw new ForbiddenError('You cannot remove this project member');
      }

      await prisma.projectMember.delete({ where: { id: target.id } });
      await invalidateMembershipCache(projectId, userId);
      await bumpBoardVersion(projectId);

      // Zero-Trust Real-Time Revocation: evict removed user from Socket room immediately
      await revokeUserFromProjectRoom(projectId, userId);

      await recordActivity({
        projectId,
        actorId: req.authUser!.id,
        actionType: 'member_removed',
        metadata: { targetUserId: userId },
      });

      emitToProject(projectId, 'member_removed', { userId });
      res.json({ data: { removed: true, userId }, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);
