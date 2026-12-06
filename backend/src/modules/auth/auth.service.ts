import crypto from 'node:crypto';
import { withTransaction } from '../../config/database';
import { env } from '../../config/env';
import { AppError } from '../../shared/errors/AppError';
import { signAccessToken } from '../../shared/security/jwt';
import { hashPassword, verifyPassword } from '../../shared/security/password';
import { generateOpaqueToken, hashToken } from '../../shared/security/tokens';
import { auditService } from '../audit/audit.service';
import { authRepository } from './auth.repository';
import { AuthUserSummary, RequestMeta } from './auth.types';

const GENERIC_AUTH_FAILURE_MSG = 'Invalid email or password.';

function computeRefreshExpiry(): Date {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export class AuthService {
  async login(
    email: string,
    password: string,
    meta: RequestMeta,
  ): Promise<{
    accessToken: string;
    refreshToken: string;
    csrfToken: string;
    user: AuthUserSummary;
  }> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await authRepository.findUserByEmail(normalizedEmail);

    if (!user || user.deleted_at !== null) {
      await auditService.record({
        userId: null,
        action: 'LOGIN_FAILED',
        module: 'auth',
        entityType: 'session',
        newValues: { email: normalizedEmail, reason: 'INVALID_CREDENTIALS' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new AppError(401, 'INVALID_CREDENTIALS', GENERIC_AUTH_FAILURE_MSG);
    }

    const passwordMatches = await verifyPassword(user.password_hash, password);
    if (!passwordMatches) {
      await auditService.record({
        userId: user.id,
        action: 'LOGIN_FAILED',
        module: 'auth',
        entityType: 'session',
        entityId: user.id,
        newValues: { email: normalizedEmail, reason: 'INVALID_CREDENTIALS' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new AppError(401, 'INVALID_CREDENTIALS', GENERIC_AUTH_FAILURE_MSG);
    }

    if (!user.is_active) {
      await auditService.record({
        userId: user.id,
        action: 'LOGIN_BLOCKED_INACTIVE',
        module: 'auth',
        entityType: 'session',
        entityId: user.id,
        newValues: { email: normalizedEmail, reason: 'ACCOUNT_INACTIVE' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Your account is deactivated. Contact an administrator.');
    }

    const rawRefreshToken = generateOpaqueToken(48);
    const csrfToken = generateOpaqueToken(24);
    const familyId = crypto.randomUUID();
    const jti = crypto.randomUUID();
    const expiresAt = computeRefreshExpiry();

    const summary = await withTransaction(async (client) => {
      await authRepository.updateLastLogin(user.id, client);
      await authRepository.insertRefreshToken(
        {
          userId: user.id,
          tokenHash: hashToken(rawRefreshToken),
          familyId,
          jti,
          expiresAt,
        },
        client,
      );

      await auditService.record({
        userId: user.id,
        action: 'LOGIN_SUCCESS',
        module: 'auth',
        entityType: 'session',
        entityId: user.id,
        newValues: { email: user.email },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return authRepository.getUserSummary(user.id, client);
    });

    if (!summary) {
      throw new AppError(500, 'AUTH_LOAD_FAILED', 'Unable to load user profile.');
    }

    return {
      accessToken: signAccessToken(user.id),
      refreshToken: rawRefreshToken,
      csrfToken,
      user: summary,
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
    meta: RequestMeta,
  ): Promise<{
    accessToken: string;
    refreshToken: string;
    csrfToken: string;
    user: AuthUserSummary;
  }> {
    if (!rawRefreshToken) {
      throw new AppError(401, 'REFRESH_TOKEN_MISSING', 'Refresh session is missing.');
    }

    const tokenHash = hashToken(rawRefreshToken);

    const outcome = await withTransaction(async (client) => {
      const stored = await authRepository.findRefreshTokenByHash(tokenHash, client, true);
      if (!stored) {
        return { status: 'UNKNOWN' as const };
      }

      const user = await authRepository.findUserById(stored.user_id, client);
      if (!user || user.deleted_at !== null || !user.is_active) {
        await authRepository.revokeTokenFamily(stored.family_id, false, client);
        return { status: 'INACTIVE' as const };
      }

      if (stored.revoked_at !== null) {
        await authRepository.revokeTokenFamily(stored.family_id, true, client);
        await auditService.record({
          userId: stored.user_id,
          action: 'REFRESH_TOKEN_REUSE_DETECTED',
          module: 'auth',
          entityType: 'session',
          entityId: stored.family_id,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          client,
        });
        return { status: 'REUSE' as const };
      }

      if (stored.expires_at.getTime() <= Date.now()) {
        await authRepository.revokeRefreshTokenById(stored.id, client);
        return { status: 'EXPIRED' as const };
      }

      const nextRawRefreshToken = generateOpaqueToken(48);
      const nextCsrfToken = generateOpaqueToken(24);
      const nextJti = crypto.randomUUID();
      const nextExpiresAt = computeRefreshExpiry();

      const nextTokenId = await authRepository.insertRefreshToken(
        {
          userId: user.id,
          tokenHash: hashToken(nextRawRefreshToken),
          familyId: stored.family_id,
          jti: nextJti,
          expiresAt: nextExpiresAt,
        },
        client,
      );

      await authRepository.markRefreshTokenReplaced(stored.id, nextTokenId, client);

      const summary = await authRepository.getUserSummary(user.id, client);
      if (!summary) {
        return { status: 'INACTIVE' as const };
      }

      return {
        status: 'OK' as const,
        accessToken: signAccessToken(user.id),
        refreshToken: nextRawRefreshToken,
        csrfToken: nextCsrfToken,
        user: summary,
      };
    });

    if (outcome.status === 'UNKNOWN' || outcome.status === 'EXPIRED') {
      throw new AppError(401, 'REFRESH_TOKEN_INVALID', 'Session has expired. Please log in again.');
    }
    if (outcome.status === 'REUSE') {
      throw new AppError(401, 'REFRESH_TOKEN_REUSED', 'Session invalidated due to token reuse detection.');
    }
    if (outcome.status === 'INACTIVE') {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Account is deactivated or unavailable.');
    }

    return {
      accessToken: outcome.accessToken,
      refreshToken: outcome.refreshToken,
      csrfToken: outcome.csrfToken,
      user: outcome.user,
    };
  }

  async logout(rawRefreshToken: string | undefined, meta: RequestMeta): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }

    const tokenHash = hashToken(rawRefreshToken);

    await withTransaction(async (client) => {
      const stored = await authRepository.findRefreshTokenByHash(tokenHash, client, true);
      if (!stored) return;

      await authRepository.revokeTokenFamily(stored.family_id, false, client);
      await auditService.record({
        userId: stored.user_id,
        action: 'LOGOUT',
        module: 'auth',
        entityType: 'session',
        entityId: stored.family_id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });
    });
  }

  async getCurrentUser(userId: string): Promise<AuthUserSummary> {
    const summary = await authRepository.getUserSummary(userId);
    if (!summary) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Current user not found.');
    }
    return summary;
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<void> {
    if (currentPassword === newPassword) {
      throw new AppError(400, 'PASSWORD_UNCHANGED', 'New password must be different from current password.');
    }

    await withTransaction(async (client) => {
      const user = await authRepository.findUserById(userId, client);
      if (!user || user.deleted_at !== null || !user.is_active) {
        throw new AppError(403, 'ACCOUNT_INACTIVE', 'Account is unavailable.');
      }

      const valid = await verifyPassword(user.password_hash, currentPassword);
      if (!valid) {
        throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
      }

      const newHash = await hashPassword(newPassword);
      await authRepository.updatePasswordHash(userId, newHash, client);
      await authRepository.revokeAllUserTokens(userId, client);

      await auditService.record({
        userId,
        action: 'PASSWORD_CHANGED',
        module: 'auth',
        entityType: 'user',
        entityId: userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });
    });
  }
}

export const authService = new AuthService();
