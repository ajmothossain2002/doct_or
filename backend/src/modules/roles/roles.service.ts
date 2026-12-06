import { withTransaction } from '../../config/database';
import { AppError } from '../../shared/errors/AppError';
import { auditService } from '../audit/audit.service';
import { RequestMeta } from '../auth/auth.types';
import { rolesRepository } from './roles.repository';

function toSlug(name: string): string {
  const slug = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || 'CUSTOM_ROLE';
}

export class RolesService {
  async listRoles() {
    return rolesRepository.list();
  }

  async getRoleById(roleId: string) {
    const role = await rolesRepository.findById(roleId);
    if (!role) {
      throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found.');
    }
    return role;
  }

  async createRole(
    input: { name: string; slug?: string; description?: string | null },
    actorId: string,
    meta: RequestMeta,
  ) {
    const slug = input.slug ? input.slug.trim().toUpperCase() : toSlug(input.name);
    return withTransaction(async (client) => {
      const created = await rolesRepository.create(
        {
          name: input.name.trim(),
          slug,
          description: input.description ?? null,
          actorId,
        },
        client,
      );

      await auditService.record({
        userId: actorId,
        action: 'ROLE_CREATED',
        module: 'roles',
        entityType: 'role',
        entityId: created.id,
        newValues: created,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return created;
    });
  }

  async updateRole(
    roleId: string,
    input: { name?: string; description?: string | null },
    actorId: string,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await rolesRepository.findById(roleId, client);
      if (!existing) {
        throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found.');
      }

      if (existing.isSystemRole) {
        throw new AppError(403, 'SYSTEM_ROLE_PROTECTED', 'System roles cannot be modified.');
      }

      await rolesRepository.update(roleId, { ...input, actorId }, client);
      const updated = await rolesRepository.findById(roleId, client);

      await auditService.record({
        userId: actorId,
        action: 'ROLE_UPDATED',
        module: 'roles',
        entityType: 'role',
        entityId: roleId,
        oldValues: { name: existing.name, description: existing.description },
        newValues: { name: updated?.name, description: updated?.description },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async deleteRole(roleId: string, actorId: string, meta: RequestMeta) {
    await withTransaction(async (client) => {
      const existing = await rolesRepository.findById(roleId, client);
      if (!existing) {
        throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found.');
      }

      if (existing.isSystemRole) {
        throw new AppError(403, 'SYSTEM_ROLE_PROTECTED', 'System roles cannot be deleted.');
      }

      if (existing.userCount > 0) {
        throw new AppError(
          409,
          'ROLE_IN_USE',
          'Cannot delete a role that is still assigned to one or more users.',
        );
      }

      await rolesRepository.delete(roleId, client);

      await auditService.record({
        userId: actorId,
        action: 'ROLE_DELETED',
        module: 'roles',
        entityType: 'role',
        entityId: roleId,
        oldValues: {
          id: existing.id,
          name: existing.name,
          slug: existing.slug,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });
    });
  }

  async replaceRolePermissions(
    roleId: string,
    permissionIds: string[],
    actorId: string,
    meta: RequestMeta,
  ) {
    const uniqueIds = Array.from(new Set(permissionIds));

    return withTransaction(async (client) => {
      const existing = await rolesRepository.findById(roleId, client);
      if (!existing) {
        throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found.');
      }

      if (existing.slug === 'SUPER_ADMIN') {
        throw new AppError(
          403,
          'SUPER_ADMIN_PROTECTED',
          'Super Admin permissions are protected to prevent accidental system lockout.',
        );
      }

      const validIds = await rolesRepository.findValidPermissionIds(uniqueIds, client);
      if (validIds.length !== uniqueIds.length) {
        throw new AppError(400, 'INVALID_PERMISSIONS', 'One or more provided permission IDs do not exist.');
      }

      await rolesRepository.replacePermissions(roleId, uniqueIds, actorId, client);
      const updated = await rolesRepository.findById(roleId, client);

      await auditService.record({
        userId: actorId,
        action: 'ROLE_PERMISSIONS_UPDATED',
        module: 'roles',
        entityType: 'role',
        entityId: roleId,
        oldValues: {
          roleSlug: existing.slug,
          permissionKeys: existing.permissions.map((p) => p.permissionKey),
        },
        newValues: {
          roleSlug: existing.slug,
          permissionKeys: updated?.permissions.map((p) => p.permissionKey) ?? [],
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }
}

export const rolesService = new RolesService();
