import { withTransaction } from '../../config/database';
import { AppError } from '../../shared/errors/AppError';
import { auditService } from '../audit/audit.service';
import { RequestMeta } from '../auth/auth.types';
import { visitsRepository } from './visits.repository';
import { VisitListFilter } from './visits.types';

export interface VisitActorScope {
  userId: string;
  canViewAll: boolean;
  canUpdateSummary: boolean;
}

export class VisitsService {
  async listVisits(filter: VisitListFilter, scope: VisitActorScope) {
    if (!scope.canViewAll && filter.doctorId && filter.doctorId !== scope.userId) {
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'You are not authorized to view another doctor’s visits.',
      );
    }

    const { items, total } = await visitsRepository.list(filter, scope.canUpdateSummary);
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

  async getVisitById(visitId: string, scope: VisitActorScope) {
    const visit = await visitsRepository.findById(visitId, scope.canUpdateSummary);
    if (!visit) {
      throw new AppError(404, 'VISIT_NOT_FOUND', 'Visit record not found.');
    }
    if (!scope.canViewAll && visit.doctorId !== scope.userId) {
      throw new AppError(403, 'OWNERSHIP_FORBIDDEN', 'You are not authorized to view this visit.');
    }
    return visit;
  }

  async updateVisitSummary(
    visitId: string,
    summary: string | null,
    scope: VisitActorScope,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await visitsRepository.findById(visitId, true, client, true);
      if (!existing) {
        throw new AppError(404, 'VISIT_NOT_FOUND', 'Visit record not found.');
      }

      if (!scope.canViewAll && existing.doctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to update this visit.',
        );
      }

      await visitsRepository.updateSummary(visitId, summary, scope.userId, client);
      const updated = await visitsRepository.findById(visitId, scope.canUpdateSummary, client);

      await auditService.record({
        userId: scope.userId,
        action: 'VISIT_SUMMARY_UPDATED',
        module: 'visits',
        entityType: 'visit',
        entityId: visitId,
        oldValues: {
          visitCode: existing.visitCode,
          hadSummary: Boolean(existing.summary),
          summaryLength: existing.summary?.length ?? 0,
        },
        newValues: {
          visitCode: existing.visitCode,
          hadSummary: Boolean(summary),
          summaryLength: summary?.length ?? 0,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }
}

export const visitsService = new VisitsService();
