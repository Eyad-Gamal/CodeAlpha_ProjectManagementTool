import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { z } from 'zod';
import { uuidSchema } from '@pmt/shared';
import { prisma } from '../../config/db';
import { env } from '../../config/env';
import { requireAuth } from '../../middlewares/auth';
import { readRateLimit, uploadRateLimit } from '../../middlewares/rateLimit';
import { requireProjectPermission } from '../../middlewares/rbac';
import { validate } from '../../middlewares/validate';
import { emitToProject } from '../../realtime/socket';
import { bumpBoardVersion } from '../../utils/boardCache';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import { recordActivity, toUserSummary } from '../../utils/mappers';
import { detectAllowedFileMagicBytes, sanitizeDownloadFilename } from '../../utils/sanitize';
import { generateUuidV7 } from '../../utils/uuid';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_BYTES,
    files: 1,
  },
});

const uploadParams = z.object({ projectId: uuidSchema, taskId: uuidSchema }).strict();
const downloadParams = z.object({ projectId: uuidSchema, attachmentId: uuidSchema }).strict();

export const attachmentsRouter = Router({ mergeParams: true });
attachmentsRouter.use(requireAuth);

attachmentsRouter.post(
  '/tasks/:taskId/attachments',
  uploadRateLimit,
  validate({ params: uploadParams }),
  requireProjectPermission('attachment:upload'),
  upload.single('file'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const taskId = String(req.params.taskId);
      const file = req.file;
      if (!file) {
        throw new BadRequestError('A file field is required');
      }

      const task = await prisma.task.findFirst({
        where: { id: taskId, projectId },
        select: { id: true },
      });
      if (!task) {
        throw new NotFoundError('Task not found in this project');
      }

      // Security: Inspect true file magic bytes (blocks spoofed MIME, SVG/HTML XSS, scripts)
      const detected = detectAllowedFileMagicBytes(file.buffer, file.originalname);
      if (!detected) {
        throw new BadRequestError(
          'Unsupported or unsafe file type. Allowed: PNG, JPEG, WebP, PDF, TXT, MD.'
        );
      }

      const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
      await fs.mkdir(uploadRoot, { recursive: true });

      const attachmentId = generateUuidV7();
      const storageKey = `${attachmentId}${detected.extension}`;
      const fullPath = path.join(uploadRoot, storageKey);
      await fs.writeFile(fullPath, file.buffer, { mode: 0o600 });

      const safeOriginalName = sanitizeDownloadFilename(file.originalname);

      const created = await prisma.taskAttachment.create({
        data: {
          id: attachmentId,
          taskId,
          uploadedById: req.authUser!.id,
          originalName: safeOriginalName,
          storageKey,
          mimeType: detected.mimeType,
          sizeBytes: file.size,
        },
        include: {
          uploadedBy: {
            select: { id: true, name: true, email: true, avatarUrl: true, jobTitle: true },
          },
        },
      });

      await recordActivity({
        projectId,
        taskId,
        actorId: req.authUser!.id,
        actionType: 'attachment_uploaded',
        metadata: { fileName: safeOriginalName, mimeType: detected.mimeType },
      });

      const dto = {
        id: created.id,
        taskId: created.taskId,
        originalName: created.originalName,
        mimeType: created.mimeType,
        sizeBytes: created.sizeBytes,
        uploadedBy: toUserSummary(created.uploadedBy),
        createdAt: created.createdAt.toISOString(),
      };

      await bumpBoardVersion(projectId);
      emitToProject(projectId, 'attachment_added', dto);
      res.status(201).json({ data: dto, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

attachmentsRouter.get(
  '/attachments/:attachmentId',
  readRateLimit,
  validate({ params: downloadParams }),
  requireProjectPermission('attachment:download'),
  async (req, res, next) => {
    try {
      const projectId = String(req.params.projectId);
      const attachmentId = String(req.params.attachmentId);

      const att = await prisma.taskAttachment.findFirst({
        where: { id: attachmentId, task: { projectId } },
      });
      if (!att) {
        throw new NotFoundError('Attachment not found in this project');
      }

      const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
      const safeKey = path.basename(att.storageKey);
      const fullPath = path.join(uploadRoot, safeKey);

      const buffer = await fs.readFile(fullPath).catch(() => null);
      if (!buffer) {
        throw new NotFoundError('Attachment file missing from storage');
      }

      res.setHeader('Content-Type', att.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitizeDownloadFilename(att.originalName)}"`
      );
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);
