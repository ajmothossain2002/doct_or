import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../shared/errors/AppError';

export const REFRESH_COOKIE_NAME = 'refresh_token';
export const CSRF_COOKIE_NAME = 'csrf_token';

const allowedOrigins = env.CORS_ORIGIN.split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyCsrf(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.includes(origin)) {
    next(new AppError(403, 'CSRF_ORIGIN_MISMATCH', 'Origin is not permitted for session mutation.'));
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.header('x-csrf-token');

  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    !cookieToken ||
    !safeCompare(cookieToken, headerToken)
  ) {
    next(new AppError(403, 'CSRF_INVALID', 'Invalid or missing CSRF verification token.'));
    return;
  }

  next();
}
