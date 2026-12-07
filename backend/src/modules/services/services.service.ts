import { withTransaction } from '../../config/database';
import { AppError } from '../../shared/errors/AppError';
import { auditService } from '../audit/audit.service';
import { RequestMeta } from '../auth/auth.types';
import { servicesRepository } from './services.repository';
import { ServiceListFilter } from './services.types';

export interface ServiceActorScope {
  userId: string;
  canViewAll: boolean;
  canRestore: boolean;
}

export class ServicesService {
  async listServices(filter: ServiceListFilter, scope: ServiceActorScope) {
    if (!scope.canViewAll && filter.doctorId && filter.doctorId !== scope.userId) {
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'You are not authorized to filter another doctor’s services.',
      );
    }
    if ((filter.status === 'deleted' || filter.status === 'all') && !scope.canViewAll && !scope.canRestore) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Missing permission to view deleted services.',
      );
    }

    const { items, total } = await servicesRepository.list(filter);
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

  async getServiceById(serviceId: string, scope: ServiceActorScope) {
    const service = await servicesRepository.findById(serviceId);
    if (!service) {
      throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service not found.');
    }
    if (service.isDeleted && !scope.canViewAll && !scope.canRestore) {
      throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service not found.');
    }
    if (!scope.canViewAll && service.doctorId !== null && service.doctorId !== scope.userId) {
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'You are not authorized to access this service.',
      );
    }
    return service;
  }

  async createService(
    input: {
      name: string;
      description?: string | null;
      pricePerDay: number;
      doctorId?: string | null;
      isActive: boolean;
    },
    scope: ServiceActorScope,
    meta: RequestMeta,
  ) {
    if (!scope.canViewAll && input.doctorId && input.doctorId !== scope.userId) {
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'You cannot create a service for another doctor.',
      );
    }

    return withTransaction(async (client) => {
      const doctorId = scope.canViewAll ? (input.doctorId ?? null) : scope.userId;

      if (doctorId) {
        const validDoctor = await servicesRepository.verifyActiveDoctor(doctorId, client);
        if (!validDoctor) {
          throw new AppError(
            400,
            'INVALID_DOCTOR',
            'Assigned doctor must be an active user with the Doctor role.',
          );
        }
      }

      const duplicate = await servicesRepository.findActiveDuplicateName(
        input.name,
        doctorId,
        undefined,
        client,
      );
      if (duplicate) {
        throw new AppError(
          409,
          'DUPLICATE_SERVICE',
          'An active service with this name already exists in this scope.',
        );
      }

      const serviceCode = await servicesRepository.generateNextServiceCode(client);
      const serviceId = await servicesRepository.create(
        {
          serviceCode,
          name: input.name.trim(),
          description: input.description ?? null,
          pricePerDay: Number(input.pricePerDay).toFixed(2),
          doctorId,
          isActive: input.isActive,
          actorId: scope.userId,
        },
        client,
      );

      const created = await servicesRepository.findById(serviceId, client);

      await auditService.record({
        userId: scope.userId,
        action: 'SERVICE_CREATED',
        module: 'services',
        entityType: 'service',
        entityId: serviceId,
        newValues: created,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return created!;
    });
  }

  async updateService(
    serviceId: string,
    input: {
      name?: string;
      description?: string | null;
      pricePerDay?: number;
      isActive?: boolean;
    },
    scope: ServiceActorScope,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await servicesRepository.findById(serviceId, client, true);
      if (!existing || existing.isDeleted) {
        throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service not found.');
      }

      if (!scope.canViewAll && existing.doctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to edit this service.',
        );
      }

      if (input.name && input.name.trim().toLowerCase() !== existing.name.toLowerCase()) {
        const duplicate = await servicesRepository.findActiveDuplicateName(
          input.name,
          existing.doctorId,
          serviceId,
          client,
        );
        if (duplicate) {
          throw new AppError(
            409,
            'DUPLICATE_SERVICE',
            'An active service with this name already exists in this scope.',
          );
        }
      }

      await servicesRepository.update(
        serviceId,
        {
          name: input.name?.trim(),
          description: input.description,
          pricePerDay:
            input.pricePerDay !== undefined ? Number(input.pricePerDay).toFixed(2) : undefined,
          isActive: input.isActive,
          actorId: scope.userId,
        },
        client,
      );

      const updated = await servicesRepository.findById(serviceId, client);

      await auditService.record({
        userId: scope.userId,
        action: 'SERVICE_UPDATED',
        module: 'services',
        entityType: 'service',
        entityId: serviceId,
        oldValues: {
          name: existing.name,
          description: existing.description,
          pricePerDay: existing.pricePerDay,
          isActive: existing.isActive,
        },
        newValues: {
          name: updated?.name,
          description: updated?.description,
          pricePerDay: updated?.pricePerDay,
          isActive: updated?.isActive,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async deleteService(serviceId: string, scope: ServiceActorScope, meta: RequestMeta) {
    return withTransaction(async (client) => {
      const existing = await servicesRepository.findById(serviceId, client, true);
      if (!existing) {
        throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service not found.');
      }

      if (!scope.canViewAll && existing.doctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to delete this service.',
        );
      }

      if (existing.isDeleted) {
        throw new AppError(409, 'ALREADY_DELETED', 'Service has already been deleted.');
      }

      await servicesRepository.softDelete(serviceId, scope.userId, client);
      const updated = await servicesRepository.findById(serviceId, client);

      await auditService.record({
        userId: scope.userId,
        action: 'SERVICE_DELETED',
        module: 'services',
        entityType: 'service',
        entityId: serviceId,
        oldValues: { serviceCode: existing.serviceCode, name: existing.name, isActive: existing.isActive },
        newValues: { isDeleted: true, isActive: false },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async restoreService(serviceId: string, scope: ServiceActorScope, meta: RequestMeta) {
    return withTransaction(async (client) => {
      const existing = await servicesRepository.findById(serviceId, client, true);
      if (!existing) {
        throw new AppError(404, 'SERVICE_NOT_FOUND', 'Service not found.');
      }

      if (!scope.canViewAll && existing.doctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to restore this service.',
        );
      }

      if (!existing.isDeleted) {
        throw new AppError(409, 'NOT_DELETED', 'Service is already active.');
      }

      const duplicate = await servicesRepository.findActiveDuplicateName(
        existing.name,
        existing.doctorId,
        serviceId,
        client,
      );
      if (duplicate) {
        throw new AppError(
          409,
          'DUPLICATE_SERVICE',
          'Cannot restore because another active service already uses this name.',
        );
      }

      await servicesRepository.restore(serviceId, scope.userId, client);
      const updated = await servicesRepository.findById(serviceId, client);

      await auditService.record({
        userId: scope.userId,
        action: 'SERVICE_RESTORED',
        module: 'services',
        entityType: 'service',
        entityId: serviceId,
        oldValues: { isDeleted: true },
        newValues: { isDeleted: false, isActive: true },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }
}

export const servicesService = new ServicesService();
