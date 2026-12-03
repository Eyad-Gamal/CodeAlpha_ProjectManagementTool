import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import multer from 'multer';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { AppError } from '../utils/errors';

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).type('application/problem+json').json({
    type: 'https://api.kanbanflow.local/errors/not-found',
    title: 'Not Found',
    status: 404,
    detail: `Route ${req.method} ${req.originalUrl} does not exist`,
    instance: req.originalUrl,
    requestId: req.requestId,
  });
}

export function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof AppError) {
    return res.status(err.status).type('application/problem+json').json({
      type: err.type,
      title: err.title,
      status: err.status,
      detail: err.message,
      instance: req.originalUrl,
      requestId: req.requestId,
      ...(err.errors ? { errors: err.errors } : {}),
    });
  }

  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).type('application/problem+json').json({
      type: 'https://api.kanbanflow.local/errors/upload-error',
      title: 'File Upload Error',
      status,
      detail:
        err.code === 'LIMIT_FILE_SIZE'
          ? `File exceeds maximum allowed size of ${Math.round(env.MAX_UPLOAD_BYTES / (1024 * 1024))}MB`
          : err.message,
      instance: req.originalUrl,
      requestId: req.requestId,
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return res.status(409).type('application/problem+json').json({
        type: 'https://api.kanbanflow.local/errors/conflict',
        title: 'Duplicate Resource',
        status: 409,
        detail: 'A record with the same unique identifier already exists',
        instance: req.originalUrl,
        requestId: req.requestId,
      });
    }
    if (err.code === 'P2025') {
      return res.status(404).type('application/problem+json').json({
        type: 'https://api.kanbanflow.local/errors/not-found',
        title: 'Not Found',
        status: 404,
        detail: 'Target resource was not found',
        instance: req.originalUrl,
        requestId: req.requestId,
      });
    }
  }

  // Handle malformed JSON body
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    return res.status(400).type('application/problem+json').json({
      type: 'https://api.kanbanflow.local/errors/invalid-json',
      title: 'Malformed JSON',
      status: 400,
      detail: 'Request body contains invalid JSON syntax',
      instance: req.originalUrl,
      requestId: req.requestId,
    });
  }

  logger.error({ err, requestId: req.requestId, path: req.originalUrl }, 'Unhandled server error');

  return res.status(500).type('application/problem+json').json({
    type: 'https://api.kanbanflow.local/errors/internal',
    title: 'Internal Server Error',
    status: 500,
    detail:
      env.NODE_ENV === 'production'
        ? 'An unexpected error occurred. Please quote your requestId when contacting support.'
        : err instanceof Error
          ? err.message
          : 'Unexpected internal error',
    instance: req.originalUrl,
    requestId: req.requestId,
  });
}
