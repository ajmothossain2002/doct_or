import { PoolClient } from 'pg';

export interface AuditEntryInput {
  userId: string | null;
  action: string;
  module: string;
  entityType: string;
  entityId?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
  client?: PoolClient;
}

export interface AuditLogRow {
  id: string;
  user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  module: string;
  entity_type: string;
  entity_id: string | null;
  old_values: unknown;
  new_values: unknown;
  ip_address: string | null;
  user_agent: string | null;
  created_at: Date;
}

export interface AuditListFilter {
  page: number;
  limit: number;
  module?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  userId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
}
