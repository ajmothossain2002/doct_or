import { permissionsRepository, PermissionRow } from './permissions.repository';

export interface GroupedPermissions {
  module: string;
  permissions: PermissionRow[];
}

export class PermissionsService {
  async listAll(): Promise<PermissionRow[]> {
    return permissionsRepository.listAll();
  }

  async listByModule(): Promise<GroupedPermissions[]> {
    const all = await permissionsRepository.listAll();
    const map = new Map<string, PermissionRow[]>();
    for (const perm of all) {
      const list = map.get(perm.module) ?? [];
      list.push(perm);
      map.set(perm.module, list);
    }
    return Array.from(map.entries()).map(([module, permissions]) => ({
      module,
      permissions,
    }));
  }
}

export const permissionsService = new PermissionsService();
