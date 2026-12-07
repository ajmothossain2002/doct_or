-- Phase 4 extension: Clinic Services Catalog (name, price per day) and invoice line item linkage.
-- Preserves all existing migrations (001-007) and existing invoice history.

CREATE SEQUENCE IF NOT EXISTS service_code_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE IF NOT EXISTS services (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    service_code  varchar(64) NOT NULL UNIQUE
        DEFAULT ('SRV-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || LPAD(nextval('service_code_seq')::text, 6, '0')),
    name          varchar(200) NOT NULL,
    description   text,
    price_per_day numeric(12, 2) NOT NULL CHECK (price_per_day >= 0),
    doctor_id     uuid REFERENCES users(id) ON DELETE SET NULL,
    is_active     boolean NOT NULL DEFAULT true,
    deleted_at    timestamptz,
    deleted_by    uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
    updated_by    uuid REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_services_active_scope_name
    ON services (COALESCE(doctor_id, '00000000-0000-0000-0000-000000000000'::uuid), LOWER(name))
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_services_doctor_active
    ON services (doctor_id, is_active)
    WHERE deleted_at IS NULL;

ALTER TABLE invoice_line_items
    ADD COLUMN IF NOT EXISTS service_id uuid REFERENCES services(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS ix_invoice_line_items_service_id
    ON invoice_line_items (service_id)
    WHERE service_id IS NOT NULL;
