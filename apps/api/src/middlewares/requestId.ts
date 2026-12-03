import type { NextFunction, Request, Response } from 'express';
import { generateUuidV7 } from '../utils/uuid';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      authUser?: {
        id: string;
        email: string;
        name: string;
      };
      projectRole?: 'owner' | 'admin' | 'member' | 'viewer';
    }
  }
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header('x-request-id');
  const safeIncoming =
    incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming) ? incoming : null;
  const id = safeIncoming ?? `req_${generateUuidV7()}`;
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
