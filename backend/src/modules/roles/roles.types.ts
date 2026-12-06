export interface RoleRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isSystemRole: boolean;
  permissionCount: number;
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoleDetail extends RoleRow {
  permissions: Array<{
    id: string;
    module: string;
    action: string;
    permissionKey: string;
    description: string | null;
  }>;
}
