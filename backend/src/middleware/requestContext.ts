import { NextFunction, Request, Response } from 'express';
import net from 'node:net';

declare global {
  namespace Express {
    interface Request {
      clientIp: string | null;
      userAgent: string | null;
      auth?: {
        userId: string;
        email: string;
        fullName: string;
        roles: string[];
        permissions: Set<string>;
      };
    }
  }
}

function normalizeIp(rawIp: string | undefined): string | null {
  if (!rawIp) return null;
  let candidate = rawIp.split(',')[0]?.trim() || '';
  if (candidate.startsWith('::ffff:')) {
    candidate = candidate.slice(7);
  }
  return net.isIP(candidate) ? candidate : null;
}

export function requestContext(req: Request, _res: Response, next: NextFunction): void {
  const forwarded = typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'] : undefined;
  req.clientIp = normalizeIp(forwarded || req.ip || req.socket.remoteAddress);
  req.userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 500) : null;
  next();
}
