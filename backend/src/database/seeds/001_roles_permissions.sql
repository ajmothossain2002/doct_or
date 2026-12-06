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
    ('calendar', 'create', 'calendar.create', 'Schedule appointments'),
    ('calendar', 'update', 'calendar.update', 'Reschedule or update appointment status'),
    ('calendar', 'delete', 'calendar.delete', 'Cancel or remove appointments'),

    ('invoices', 'view', 'invoices.view', 'View invoices within authorized scope'),
    ('invoices', 'create', 'invoices.create', 'Generate visit invoices'),
    ('invoices', 'download', 'invoices.download', 'Download invoice PDFs'),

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
