import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../shared/errors/AppError';
import { sendError } from '../shared/utils/response';

interface PgLikeError {
  code?: string;
  constraint?: string;
}

export function notFoundHandler(_req: Request, res: Response): void {
  sendError(res, {
    statusCode: 404,
    code: 'NOT_FOUND',
    message: 'The requested resource or endpoint was not found.',
  });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    sendError(res, {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      details: err.details,
    });
    return;
  }

  if (err instanceof ZodError) {
    sendError(res, {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed.',
      details: err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return;
  }

  const pgErr = err as PgLikeError | undefined;
  if (pgErr?.code === '23505') {
    sendError(res, {
      statusCode: 409,
      code: 'DUPLICATE_RESOURCE',
      message: 'A record with the provided unique identifier already exists.',
    });
    return;
  }

  if (pgErr?.code === '23503') {
    sendError(res, {
      statusCode: 409,
      code: 'REFERENCE_CONFLICT',
      message: 'Operation conflicts with referenced records.',
    });
    return;
  }

  if (pgErr?.code === '23P01') {
    sendError(res, {
      statusCode: 409,
      code: 'SCHEDULE_CONFLICT',
      message: 'The selected time slot conflicts with an existing appointment.',
    });
    return;
  }

  if (pgErr?.code === 'ECONNREFUSED' || pgErr?.code === '57P01' || pgErr?.code === '57P03') {
    sendError(res, {
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database service is temporarily unavailable.',
    });
    return;
  }

  console.error('Unhandled backend error:', err instanceof Error ? err.message : 'Unknown error');
  sendError(res, {
    statusCode: 500,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected server error occurred.',
  });
}
