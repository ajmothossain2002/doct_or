import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { checkDatabaseHealth } from './config/database';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requestContext } from './middleware/requestContext';
import appointmentsRoutes from './modules/appointments/appointments.routes';
import calendarRoutes from './modules/appointments/calendar.routes';
import auditRoutes from './modules/audit/audit.routes';
import authRoutes from './modules/auth/auth.routes';
import dashboardRoutes from './modules/dashboard/dashboard.routes';
import invoicesRoutes from './modules/invoices/invoices.routes';
import patientsRoutes from './modules/patients/patients.routes';
import permissionsRoutes from './modules/permissions/permissions.routes';
import reportsRoutes from './modules/reports/reports.routes';
import rolesRoutes from './modules/roles/roles.routes';
import servicesRoutes from './modules/services/services.routes';
import usersRoutes from './modules/users/users.routes';
import visitsRoutes from './modules/visits/visits.routes';

const allowedOrigins = env.CORS_ORIGIN.split(',')
  .map((o) => o.trim())
  .filter(Boolean);

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('CORS origin denied'));
      },
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(requestContext);

  const healthHandler = async (_req: express.Request, res: express.Response) => {
    const dbOk = await checkDatabaseHealth();
    res.status(dbOk ? 200 : 503).json({
      success: dbOk,
      message: dbOk ? 'Service healthy' : 'Database unavailable',
      data: {
        status: dbOk ? 'ok' : 'degraded',
        database: dbOk ? 'connected' : 'disconnected',
      },
      meta: null,
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/users', usersRoutes);
  app.use('/api/v1/roles', rolesRoutes);
  app.use('/api/v1/permissions', permissionsRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/audit-logs', auditRoutes);
  app.use('/api/v1/patients', patientsRoutes);
  app.use('/api/v1/services', servicesRoutes);
  app.use('/api/v1/appointments', appointmentsRoutes);
  app.use('/api/v1/visits', visitsRoutes);
  app.use('/api/v1/calendar', calendarRoutes);
  app.use('/api/v1/invoices', invoicesRoutes);
  app.use('/api/v1/reports', reportsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
