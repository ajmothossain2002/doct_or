import { NextFunction, Request, Response, Router } from 'express';
import { pool } from '../../config/database';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { sendSuccess } from '../../shared/utils/response';
import { appointmentsRepository } from '../appointments/appointments.repository';
import { patientsRepository } from '../patients/patients.repository';

const router = Router();
router.use(authenticate);

router.get('/summary', requirePermission('dashboard.view'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.auth!.userId;
    const perms = req.auth!.permissions;
    const canViewAdminStats = perms.has('users.view') || perms.has('roles.view') || perms.has('audit.view');

    let adminSummary: {
      totalUsers: number;
      activeUsers: number;
      inactiveUsers: number;
      totalDoctors: number;
      totalRoles: number;
      recentAuditEvents24h: number;
      doctors: Array<{
        userId: string;
        fullName: string;
        email: string;
        isActive: boolean;
        doctorCode: string | null;
        specialization: string | null;
        qualification: string | null;
      }>;
    } | null = null;

    if (canViewAdminStats) {
      const [countsRes, doctorsRes] = await Promise.all([
        pool.query<{
          total_users: string;
          active_users: string;
          inactive_users: string;
          total_doctors: string;
          total_roles: string;
          recent_audits: string;
        }>(
          `SELECT
             (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL)::text AS total_users,
             (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND is_active = true)::text AS active_users,
             (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND is_active = false)::text AS inactive_users,
             (SELECT COUNT(DISTINCT ur.user_id)
              FROM user_roles ur
              JOIN roles r ON r.id = ur.role_id
              JOIN users u ON u.id = ur.user_id
              WHERE r.slug = 'DOCTOR' AND u.deleted_at IS NULL)::text AS total_doctors,
             (SELECT COUNT(*) FROM roles)::text AS total_roles,
             (SELECT COUNT(*) FROM audit_logs WHERE created_at >= now() - interval '24 hours')::text AS recent_audits`,
        ),
        pool.query<{
          user_id: string;
          full_name: string;
          email: string;
          is_active: boolean;
          doctor_code: string | null;
          specialization: string | null;
          qualification: string | null;
        }>(
          `SELECT u.id AS user_id, u.full_name, u.email, u.is_active,
                  dp.doctor_code, dp.specialization, dp.qualification
           FROM users u
           JOIN user_roles ur ON ur.user_id = u.id
           JOIN roles r ON r.id = ur.role_id
           LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
           WHERE r.slug = 'DOCTOR' AND u.deleted_at IS NULL
           ORDER BY u.full_name ASC
           LIMIT 20`,
        ),
      ]);

      const c = countsRes.rows[0]!;
      adminSummary = {
        totalUsers: Number(c.total_users),
        activeUsers: Number(c.active_users),
        inactiveUsers: Number(c.inactive_users),
        totalDoctors: Number(c.total_doctors),
        totalRoles: Number(c.total_roles),
        recentAuditEvents24h: Number(c.recent_audits),
        doctors: doctorsRes.rows.map((d) => ({
          userId: d.user_id,
          fullName: d.full_name,
          email: d.email,
          isActive: d.is_active,
          doctorCode: d.doctor_code,
          specialization: d.specialization,
          qualification: d.qualification,
        })),
      };
    }

    const [assignedPatientsCount, appointmentStats] = await Promise.all([
      patientsRepository.countForDoctor(userId),
      appointmentsRepository.getDoctorStats(userId),
    ]);

    sendSuccess(res, {
      message: 'Dashboard summary fetched successfully.',
      data: {
        adminSummary,
        doctorSummary: {
          assignedPatientsCount,
          upcomingAppointmentsCount: appointmentStats.upcomingCount,
          completedVisitsCount: appointmentStats.completedCount,
          upcomingAppointments: appointmentStats.upcomingAppointments,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
