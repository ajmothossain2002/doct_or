import { withTransaction } from '../../config/database';
import { AppError } from '../../shared/errors/AppError';
import { hashPassword } from '../../shared/security/password';
import { auditService } from '../audit/audit.service';
import { RequestMeta } from '../auth/auth.types';
import { usersRepository } from './users.repository';
import { UserListFilter } from './users.types';

export class UsersService {
  async listUsers(filter: UserListFilter) {
    const { items, total } = await usersRepository.list(filter);
    return {
      items,
      meta: {
        page: filter.page,
        limit: filter.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / filter.limit)),
      },
    };
  }

  async getUserById(userId: string) {
    const user = await usersRepository.findById(userId);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
    }
    return user;
  }

  async createUser(
    input: {
      email: string;
      phone?: string | null;
      fullName: string;
      password: string;
      isActive: boolean;
      isVerified: boolean;
      roleIds: string[];
      doctorProfile?: {
        doctorCode: string;
        specialization?: string | null;
        qualification?: string | null;
        registrationNumber?: string | null;
      } | null;
    },
    actorId: string,
    meta: RequestMeta,
  ) {
    const uniqueRoleIds = Array.from(new Set(input.roleIds));
    const passwordHash = await hashPassword(input.password);

    return withTransaction(async (client) => {
      const validRoles = await usersRepository.findRolesByIds(uniqueRoleIds, client);
      if (validRoles.length !== uniqueRoleIds.length) {
        throw new AppError(400, 'INVALID_ROLES', 'One or more specified roles do not exist.');
      }

      const userId = await usersRepository.createUser(
        {
          email: input.email.trim().toLowerCase(),
          phone: input.phone ? input.phone.trim() : null,
          fullName: input.fullName.trim(),
          passwordHash,
          isActive: input.isActive,
          isVerified: input.isVerified,
          actorId,
        },
        client,
      );

      await usersRepository.replaceUserRoles(userId, uniqueRoleIds, actorId, client);

      if (input.doctorProfile) {
        await usersRepository.upsertDoctorProfile(userId, input.doctorProfile, actorId, client);
      }

      const created = await usersRepository.findById(userId, client);

      await auditService.record({
        userId: actorId,
        action: 'USER_CREATED',
        module: 'users',
        entityType: 'user',
        entityId: userId,
        newValues: created,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return created!;
    });
  }

  async updateUser(
    userId: string,
    input: {
      email?: string;
      phone?: string | null;
      fullName?: string;
      isVerified?: boolean;
      doctorProfile?: {
        doctorCode: string;
        specialization?: string | null;
        qualification?: string | null;
        registrationNumber?: string | null;
      } | null;
    },
    actorId: string,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await usersRepository.findById(userId, client);
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      }

      await usersRepository.updateUser(
        userId,
        {
          email: input.email ? input.email.trim().toLowerCase() : undefined,
          phone: input.phone === undefined ? undefined : input.phone ? input.phone.trim() : null,
          fullName: input.fullName ? input.fullName.trim() : undefined,
          isVerified: input.isVerified,
          actorId,
        },
        client,
      );

      if (input.doctorProfile) {
        await usersRepository.upsertDoctorProfile(userId, input.doctorProfile, actorId, client);
      }

      const updated = await usersRepository.findById(userId, client);

      await auditService.record({
        userId: actorId,
        action: 'USER_UPDATED',
        module: 'users',
        entityType: 'user',
        entityId: userId,
        oldValues: existing,
        newValues: updated,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async updateUserStatus(
    userId: string,
    isActive: boolean,
    actorId: string,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await usersRepository.findById(userId, client);
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      }

      const isSuperAdmin = existing.roles.some((r) => r.slug === 'SUPER_ADMIN');
      if (!isActive && existing.isActive && isSuperAdmin) {
        const activeCount = await usersRepository.countActiveSuperAdminsForUpdate(client);
        if (activeCount <= 1) {
          throw new AppError(
            409,
            'LAST_SUPER_ADMIN_PROTECTED',
            'Cannot deactivate the last active Super Admin account.',
          );
        }
      }

      await usersRepository.updateUserStatus(userId, isActive, actorId, client);
      const updated = await usersRepository.findById(userId, client);

      await auditService.record({
        userId: actorId,
        action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        module: 'users',
        entityType: 'user',
        entityId: userId,
        oldValues: { isActive: existing.isActive },
        newValues: { isActive },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async replaceUserRoles(
    userId: string,
    roleIds: string[],
    actorId: string,
    meta: RequestMeta,
  ) {
    const uniqueRoleIds = Array.from(new Set(roleIds));

    return withTransaction(async (client) => {
      const existing = await usersRepository.findById(userId, client);
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      }

      const validRoles = await usersRepository.findRolesByIds(uniqueRoleIds, client);
      if (validRoles.length !== uniqueRoleIds.length) {
        throw new AppError(400, 'INVALID_ROLES', 'One or more specified roles do not exist.');
      }

      const hadSuperAdmin = existing.roles.some((r) => r.slug === 'SUPER_ADMIN');
      const willHaveSuperAdmin = validRoles.some((r) => r.slug === 'SUPER_ADMIN');

      if (hadSuperAdmin && !willHaveSuperAdmin && existing.isActive) {
        const activeCount = await usersRepository.countActiveSuperAdminsForUpdate(client);
        if (activeCount <= 1) {
          throw new AppError(
            409,
            'LAST_SUPER_ADMIN_PROTECTED',
            'Cannot remove the Super Admin role from the last active Super Admin.',
          );
        }
      }

      await usersRepository.replaceUserRoles(userId, uniqueRoleIds, actorId, client);
      const updated = await usersRepository.findById(userId, client);

      await auditService.record({
        userId: actorId,
        action: 'USER_ROLES_UPDATED',
        module: 'users',
        entityType: 'user',
        entityId: userId,
        oldValues: { roles: existing.roles.map((r) => r.slug) },
        newValues: { roles: updated?.roles.map((r) => r.slug) ?? [] },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }
}

export const usersService = new UsersService();
