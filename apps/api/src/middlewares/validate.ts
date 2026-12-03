import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodIssue, type ZodTypeAny } from 'zod';
import { BadRequestError } from '../utils/errors';

interface ValidationSchemas {
  body?: ZodTypeAny;
  params?: ZodTypeAny;
  query?: ZodTypeAny;
}

function extractZodIssues(err: unknown): ZodIssue[] | null {
  if (err instanceof ZodError) return err.issues;
  if (
    err &&
    typeof err === 'object' &&
    'issues' in err &&
    Array.isArray((err as { issues: unknown }).issues)
  ) {
    return (err as { issues: ZodIssue[] }).issues;
  }
  return null;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      next();
    } catch (err) {
      const issues = extractZodIssues(err);
      if (issues) {
        const errors = issues.map((issue) => ({
          path: issue.path.join('.') || 'payload',
          message: issue.message,
        }));
        return next(new BadRequestError('Request validation failed', errors));
      }
      next(err);
    }
  };
}
