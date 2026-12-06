-- Doctor ERP Phase 1 Initial Schema
-- UTC timestamps persisted natively with timestamptz.
-- UUID primary keys via pgcrypto / built-in gen_random_uuid().

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ─── Migration Tracking ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS schema_migrations (
    version     varchar(120) PRIMARY KEY,
    applied_at  timestamptz NOT NULL DEFAULT now()
);

-- ─── Users & Doctor Profiles ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email           varchar(320) NOT NULL,
    phone           varchar(32),
    password_hash   varchar(255) NOT NULL,
    full_name       varchar(255) NOT NULL,
    is_active       boolean NOT NULL DEFAULT true,
    is_verified     boolean NOT NULL DEFAULT false,
    last_login_at   timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
    updated_by      uuid REFERENCES users(id) ON DELETE SET NULL,
    deleted_at      timestamptz,
    deleted_by      uuid REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email_lower
    ON users (LOWER(email));
CREATE UNIQUE INDEX IF NOT EXISTS ix_users_phone_active
    ON users (phone)
    WHERE phone IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_users_is_active
    ON users (is_active)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_users_created_at
    ON users (created_at DESC);

CREATE TABLE IF NOT EXISTS doctor_profiles (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
    doctor_code         varchar(64) NOT NULL UNIQUE,
    specialization      varchar(255),
    qualification       varchar(255),
    registration_number varchar(128),
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    created_by          uuid REFERENCES users(id) ON DELETE SET NULL,
    updated_by          uuid REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_doctor_profiles_reg_no
    ON doctor_profiles (LOWER(registration_number))
    WHERE registration_number IS NOT NULL;

-- ─── Dynamic RBAC ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS roles (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name            varchar(120) NOT NULL,
    slug            varchar(80) NOT NULL UNIQUE,
    description     text,
    is_system_role  boolean NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
    updated_by      uuid REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_roles_name_lower
    ON roles (LOWER(name));

CREATE TABLE IF NOT EXISTS permissions (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    module          varchar(80) NOT NULL,
    action          varchar(80) NOT NULL,
    permission_key  varchar(160) NOT NULL UNIQUE,
    description     text
);

CREATE INDEX IF NOT EXISTS ix_permissions_module
    ON permissions (module, action);

CREATE TABLE IF NOT EXISTS user_roles (
    user_id     uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    role_id     uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    assigned_by uuid REFERENCES users(id) ON DELETE SET NULL,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS ix_user_roles_role_id
    ON user_roles (role_id);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id       uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
    assigned_by   uuid REFERENCES users(id) ON DELETE SET NULL,
    assigned_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS ix_role_permissions_permission_id
    ON role_permissions (permission_id);

-- ─── Foundational Clinical Entities (Phase 2 Prep) ───────────────────────────
CREATE TABLE IF NOT EXISTS patients (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_code      varchar(64) NOT NULL UNIQUE,
    full_name         varchar(255) NOT NULL,
    phone             varchar(32),
    email             varchar(320),
    gender            varchar(32),
    date_of_birth     date,
    address           text,
    primary_doctor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    notes             text,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    created_by        uuid REFERENCES users(id) ON DELETE SET NULL,
    updated_by        uuid REFERENCES users(id) ON DELETE SET NULL,
    deleted_at        timestamptz,
    deleted_by        uuid REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_patients_primary_doctor_id
    ON patients (primary_doctor_id)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_patients_full_name
    ON patients (LOWER(full_name))
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS appointments (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id       uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    doctor_id        uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    appointment_date date NOT NULL,
    start_time       time NOT NULL,
    end_time         time NOT NULL,
    status           varchar(32) NOT NULL DEFAULT 'SCHEDULED'
        CHECK (status IN ('SCHEDULED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW')),
    reason           text,
    notes            text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    created_by       uuid REFERENCES users(id) ON DELETE SET NULL,
    updated_by       uuid REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT chk_appointments_time_order CHECK (end_time > start_time),
    CONSTRAINT excl_appointments_doctor_overlap EXCLUDE USING gist (
        doctor_id WITH =,
        tsrange((appointment_date + start_time), (appointment_date + end_time), '[)') WITH &&
    ) WHERE (status NOT IN ('CANCELLED', 'NO_SHOW'))
);

CREATE INDEX IF NOT EXISTS ix_appointments_doctor_schedule
    ON appointments (doctor_id, appointment_date, start_time);
CREATE INDEX IF NOT EXISTS ix_appointments_patient_id
    ON appointments (patient_id);

-- ─── Session Refresh Tokens ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS refresh_tokens (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id               uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash            varchar(64) NOT NULL UNIQUE,
    family_id             uuid NOT NULL,
    jti                   uuid NOT NULL UNIQUE,
    expires_at            timestamptz NOT NULL,
    revoked_at            timestamptz,
    replaced_by_token_id  uuid REFERENCES refresh_tokens(id) ON DELETE SET NULL,
    reuse_detected_at     timestamptz,
    created_at            timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_refresh_tokens_user_id
    ON refresh_tokens (user_id);
CREATE INDEX IF NOT EXISTS ix_refresh_tokens_family_id
    ON refresh_tokens (family_id);

-- ─── Append-Only Centralized Audit Logs ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit_logs (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid REFERENCES users(id) ON DELETE SET NULL,
    action      varchar(80) NOT NULL,
    module      varchar(80) NOT NULL,
    entity_type varchar(80) NOT NULL,
    entity_id   uuid,
    old_values  jsonb,
    new_values  jsonb,
    ip_address  inet,
    user_agent  text,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_audit_logs_created_at
    ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_logs_module_action
    ON audit_logs (module, action, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_logs_entity
    ON audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS ix_audit_logs_user_id
    ON audit_logs (user_id, created_at DESC);
