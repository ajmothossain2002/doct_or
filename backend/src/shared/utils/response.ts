import { Response } from 'express';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function sendSuccess<T>(
  res: Response,
  options: {
    statusCode?: number;
    message: string;
    data: T;
    meta?: PaginationMeta | null;
  },
): Response {
  return res.status(options.statusCode ?? 200).json({
    success: true,
    message: options.message,
    data: options.data,
    meta: options.meta ?? null,
  });
}

export function sendError(
  res: Response,
  options: {
    statusCode: number;
    code: string;
    message: string;
    details?: unknown;
  },
): Response {
  return res.status(options.statusCode).json({
    success: false,
    message: options.message,
    error: {
      code: options.code,
      ...(options.details !== undefined ? { details: options.details } : {}),
    },
    meta: null,
  });
}
