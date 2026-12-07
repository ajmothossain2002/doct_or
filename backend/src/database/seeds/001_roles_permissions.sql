-- Idempotent seed for system roles, data-driven permissions, and initial role-permission mappings.

INSERT INTO permissions (module, action, permission_key, description) VALUES
    ('dashboard', 'view', 'dashboard.view', 'View dashboard summary'),

    ('users', 'view', 'users.view', 'View user accounts and profiles'),
    ('users', 'create', 'users.create', 'Create new user accounts'),
    ('users', 'update', 'users.update', 'Update user accounts and assign roles'),
    ('users', 'activate', 'users.activate', 'Activate inactive user accounts'),
    ('users', 'deactivate', 'users.deactivate', 'Deactivate active user accounts'),

    ('roles', 'view', 'roles.view', 'View roles and their permission sets'),
    ('roles', 'create', 'roles.create', 'Create custom roles'),
    ('roles', 'update', 'roles.update', 'Update custom roles'),
    ('roles', 'delete', 'roles.delete', 'Delete eligible custom roles'),
    ('roles', 'assign_permissions', 'roles.assign_permissions', 'Assign or revoke permissions on roles'),

    ('patients', 'view', 'patients.view', 'View patient records within authorized ownership scope'),
    ('patients', 'create', 'patients.create', 'Register new patients'),
    ('patients', 'update', 'patients.update', 'Update permitted patient details'),
    ('patients', 'delete', 'patients.delete', 'Soft-delete patient records (legacy alias)'),
    ('patients', 'archive', 'patients.archive', 'Archive patient records'),
    ('patients', 'restore', 'patients.restore', 'Restore archived patient records'),
    ('patients', 'assign', 'patients.assign', 'Assign or reassign primary doctor for a patient'),
    ('patients', 'view_all', 'patients.view_all', 'View all patients across all doctors'),
    ('patients', 'view_audit', 'patients.view_audit', 'View patient-specific audit history'),

    ('calendar', 'view', 'calendar.view', 'View appointment calendar within authorized scope'),
    ('calendar', 'create', 'calendar.create', 'Schedule appointments (calendar alias)'),
    ('calendar', 'update', 'calendar.update', 'Reschedule or update appointments (calendar alias)'),
    ('calendar', 'delete', 'calendar.delete', 'Cancel appointments (calendar alias)'),

    ('appointments', 'view', 'appointments.view', 'View own appointments and details'),
    ('appointments', 'view_all', 'appointments.view_all', 'View appointments across all doctors'),
    ('appointments', 'create', 'appointments.create', 'Schedule new appointments'),
    ('appointments', 'update', 'appointments.update', 'Update appointment details'),
    ('appointments', 'reschedule', 'appointments.reschedule', 'Reschedule existing appointments'),
    ('appointments', 'cancel', 'appointments.cancel', 'Cancel scheduled or confirmed appointments'),
    ('appointments', 'complete', 'appointments.complete', 'Mark appointments as completed'),
    ('appointments', 'mark_no_show', 'appointments.mark_no_show', 'Mark appointments as no-show'),
    ('appointments', 'assign_doctor', 'appointments.assign_doctor', 'Assign or reassign appointment doctor'),
    ('appointments', 'view_audit', 'appointments.view_audit', 'View appointment audit history'),

    ('visits', 'view', 'visits.view', 'View visit records within authorized scope'),
    ('visits', 'complete', 'visits.complete', 'Complete appointments and create visit records'),
    ('visits', 'update_summary', 'visits.update_summary', 'Create or update visit outcome summary'),

    ('invoices', 'view', 'invoices.view', 'View invoices within authorized scope'),
    ('invoices', 'view_all', 'invoices.view_all', 'View invoices across all doctors'),
    ('invoices', 'create', 'invoices.create', 'Create draft and visit invoices'),
    ('invoices', 'issue', 'invoices.issue', 'Issue finalized invoices'),
    ('invoices', 'download', 'invoices.download', 'Download invoice PDFs'),
    ('invoices', 'void', 'invoices.void', 'Void issued or draft invoices with reason'),

    ('payments', 'view', 'payments.view', 'View payment records within authorized scope'),
    ('payments', 'create', 'payments.create', 'Record invoice payments'),
    ('payments', 'view_all', 'payments.view_all', 'View payment records across all doctors'),

    ('services', 'view', 'services.view', 'View clinic and own services catalog'),
    ('services', 'view_all', 'services.view_all', 'View all services across doctors including deleted'),
    ('services', 'create', 'services.create', 'Create new services with per-day pricing'),
    ('services', 'update', 'services.update', 'Update service details and per-day pricing'),
    ('services', 'delete', 'services.delete', 'Soft-delete services'),
    ('services', 'restore', 'services.restore', 'Restore soft-deleted services'),

    ('reports', 'view', 'reports.view', 'View practice reports'),
    ('reports', 'daily_income', 'reports.daily_income', 'View daily income report'),
    ('reports', 'monthly_income', 'reports.monthly_income', 'View monthly income report'),

    ('audit', 'view', 'audit.view', 'View centralized system audit logs')
ON CONFLICT (permission_key) DO UPDATE SET
    module = EXCLUDED.module,
    action = EXCLUDED.action,
    description = EXCLUDED.description;

INSERT INTO roles (name, slug, description, is_system_role) VALUES
    ('Super Admin', 'SUPER_ADMIN', 'System owner with full administrative access', true),
    ('Doctor', 'DOCTOR', 'Medical practitioner with isolated access to own practice data', true)
ON CONFLICT (slug) DO NOTHING;

-- Grant all permissions to SUPER_ADMIN
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.slug = 'SUPER_ADMIN'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Seed initial default permissions for DOCTOR only if DOCTOR currently has no mappings
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN (
    'dashboard.view',
    'patients.view',
    'patients.create',
    'patients.update',
    'calendar.view',
    'calendar.create',
    'calendar.update',
    'invoices.view',
    'invoices.create',
    'invoices.download',
    'reports.view',
    'reports.daily_income',
    'reports.monthly_income'
)
WHERE r.slug = 'DOCTOR'
  AND NOT EXISTS (
      SELECT 1 FROM role_permissions rp WHERE rp.role_id = r.id
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant Phase 3 doctor workflow permissions if DOCTOR has not yet received any appointments.* permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN (
    'appointments.view',
    'appointments.create',
    'appointments.update',
    'appointments.reschedule',
    'appointments.cancel',
    'appointments.complete',
    'appointments.mark_no_show'
)
WHERE r.slug = 'DOCTOR'
  AND NOT EXISTS (
      SELECT 1
      FROM role_permissions rp
      JOIN permissions ep ON ep.id = rp.permission_id
      WHERE rp.role_id = r.id AND ep.module = 'appointments'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant Phase 4 doctor workflow permissions if DOCTOR has not yet received visits.* or payments.* permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN (
    'visits.view',
    'visits.complete',
    'visits.update_summary',
    'invoices.issue',
    'invoices.void',
    'payments.view',
    'payments.create'
)
WHERE r.slug = 'DOCTOR'
  AND NOT EXISTS (
      SELECT 1
      FROM role_permissions rp
      JOIN permissions ep ON ep.id = rp.permission_id
      WHERE rp.role_id = r.id AND ep.module = 'visits'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant Services catalog permissions if DOCTOR has not yet received any services.* permissions
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.permission_key IN (
    'services.view',
    'services.create',
    'services.update',
    'services.delete',
    'services.restore'
)
WHERE r.slug = 'DOCTOR'
  AND NOT EXISTS (
      SELECT 1
      FROM role_permissions rp
      JOIN permissions ep ON ep.id = rp.permission_id
      WHERE rp.role_id = r.id AND ep.module = 'services'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;
