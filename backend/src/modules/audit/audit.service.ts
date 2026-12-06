import { auditRepository } from './audit.repository';
import { AuditEntryInput, AuditListFilter } from './audit.types';

export class AuditService {
  async record(entry: AuditEntryInput): Promise<void> {
    await auditRepository.insert(entry);
  }

  async listLogs(filter: AuditListFilter) {
    const { items, total } = await auditRepository.list(filter);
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
}

export const auditService = new AuditService();
