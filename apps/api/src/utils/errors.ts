export class AppError extends Error {
  readonly status: number;
  readonly type: string;
  readonly title: string;
  readonly errors?: Array<{ path: string; message: string }>;

  constructor(options: {
    status: number;
    type: string;
    title: string;
    detail: string;
    errors?: Array<{ path: string; message: string }>;
  }) {
    super(options.detail);
    this.status = options.status;
    this.type = options.type;
    this.title = options.title;
    this.errors = options.errors;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class BadRequestError extends AppError {
  constructor(detail: string, errors?: Array<{ path: string; message: string }>) {
    super({
      status: 400,
      type: 'https://api.kanbanflow.local/errors/bad-request',
      title: 'Bad Request',
      detail,
      errors,
    });
  }
}

export class UnauthorizedError extends AppError {
  constructor(detail = 'Authentication required') {
    super({
      status: 401,
      type: 'https://api.kanbanflow.local/errors/unauthorized',
      title: 'Unauthorized',
      detail,
    });
  }
}

export class ForbiddenError extends AppError {
  constructor(detail = 'You do not have permission to perform this action') {
    super({
      status: 403,
      type: 'https://api.kanbanflow.local/errors/forbidden',
      title: 'Forbidden',
      detail,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(detail = 'Requested resource was not found') {
    super({
      status: 404,
      type: 'https://api.kanbanflow.local/errors/not-found',
      title: 'Not Found',
      detail,
    });
  }
}

export class ConflictError extends AppError {
  constructor(detail: string) {
    super({
      status: 409,
      type: 'https://api.kanbanflow.local/errors/conflict',
      title: 'Conflict',
      detail,
    });
  }
}

export class TooManyRequestsError extends AppError {
  constructor(detail = 'Too many requests. Please slow down and try again shortly.') {
    super({
      status: 429,
      type: 'https://api.kanbanflow.local/errors/rate-limit',
      title: 'Too Many Requests',
      detail,
    });
  }
}
