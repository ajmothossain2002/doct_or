import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { env } from '../src/config/env';
import { assertDoctorRecordAccess } from '../src/middleware/authorize';
import { CSRF_COOKIE_NAME, verifyCsrf } from '../src/middleware/csrf';
import { AppError } from '../src/shared/errors/AppError';
import { signAccessToken, verifyAccessToken } from '../src/shared/security/jwt';
import { hashPassword, verifyPassword } from '../src/shared/security/password';
import { sanitizeAuditSnapshot } from '../src/shared/security/sanitize';

describe('Security & Authorization Unit Tests', () => {
  it('hashes passwords with Argon2id and verifies accurately', async () => {
    const hash = await hashPassword('StrongPass@123');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, 'StrongPass@123')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPass@123')).toBe(false);
  });

  it('signs and verifies short-lived access tokens', () => {
    const token = signAccessToken('11111111-1111-4111-8111-111111111111');
    const payload = verifyAccessToken(token);
    expect(payload.sub).toBe('11111111-1111-4111-8111-111111111111');
    expect(payload.type).toBe('access');
    expect(() => verifyAccessToken(`${token}tampered`)).toThrow();
  });

  it('strips secrets and tokens recursively from audit snapshots', () => {
    const clean = sanitizeAuditSnapshot({
      email: 'doc@example.com',
      password: 'plain',
      password_hash: 'hash',
      access_token: 'jwt',
      refresh_token: 'rt',
      nested: {
        secret: 's',
        csrf_token: 'c',
        fullName: 'Dr. Rao',
      },
    }) as Record<string, unknown>;

    expect(clean.email).toBe('doc@example.com');
    expect(clean.password).toBeUndefined();
    expect(clean.password_hash).toBeUndefined();
    expect(clean.access_token).toBeUndefined();
    expect(clean.refresh_token).toBeUndefined();
    expect((clean.nested as Record<string, unknown>).secret).toBeUndefined();
    expect((clean.nested as Record<string, unknown>).csrf_token).toBeUndefined();
    expect((clean.nested as Record<string, unknown>).fullName).toBe('Dr. Rao');
  });

  it('enforces doctor ownership isolation and rejects mismatched doctor IDs', () => {
    const docReq = {
      auth: {
        userId: 'doc-1',
        email: 'doc1@clinic.local',
        fullName: 'Doctor One',
        roles: ['DOCTOR'],
        permissions: new Set(['patients.view']),
      },
    } as unknown as Request;

    expect(() => assertDoctorRecordAccess(docReq, 'doc-1', 'users.view')).not.toThrow();
    expect(() => assertDoctorRecordAccess(docReq, 'doc-2', 'users.view')).toThrow(AppError);
  });

  it('validates CSRF double-submit token and origin header', () => {
    const nextErrors: unknown[] = [];
    const next: NextFunction = (err?: unknown) => nextErrors.push(err ?? null);

    const badReq = {
      headers: {},
      cookies: { [CSRF_COOKIE_NAME]: 'abc' },
      header: () => 'xyz',
    } as unknown as Request;
    verifyCsrf(badReq, {} as Response, next);
    expect(nextErrors[0]).toBeInstanceOf(AppError);

    const allowedOrigin = env.CORS_ORIGIN.split(',')[0]!.trim();
    const goodReq = {
      headers: { origin: allowedOrigin },
      cookies: { [CSRF_COOKIE_NAME]: 'matching-csrf' },
      header: (name: string) => (name.toLowerCase() === 'x-csrf-token' ? 'matching-csrf' : undefined),
    } as unknown as Request;
    verifyCsrf(goodReq, {} as Response, next);
    expect(nextErrors[1]).toBeNull();
  });
});
