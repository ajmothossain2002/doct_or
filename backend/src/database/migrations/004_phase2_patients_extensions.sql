-- Phase 2 PRD: Extend patients table with structured contact/address/emergency fields and search indexes.
-- Preserves all existing Phase 1/2 records without modifying already-applied migrations.

ALTER TABLE patients
    ADD COLUMN IF NOT EXISTS address_line            text,
    ADD COLUMN IF NOT EXISTS city                    varchar(120),
    ADD COLUMN IF NOT EXISTS state                   varchar(120),
    ADD COLUMN IF NOT EXISTS postal_code             varchar(32),
    ADD COLUMN IF NOT EXISTS country                 varchar(100) DEFAULT 'India',
    ADD COLUMN IF NOT EXISTS emergency_contact_name  varchar(255),
    ADD COLUMN IF NOT EXISTS emergency_contact_phone varchar(32);

-- Backfill address_line from legacy address column if present
UPDATE patients
SET address_line = address
WHERE address_line IS NULL AND address IS NOT NULL;

UPDATE patients
SET country = 'India'
WHERE country IS NULL;

CREATE INDEX IF NOT EXISTS ix_patients_updated_at
    ON patients (updated_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS ix_patients_deleted_at
    ON patients (deleted_at);

CREATE INDEX IF NOT EXISTS ix_patients_phone_normalized
    ON patients (regexp_replace(COALESCE(phone, ''), '[^0-9+]', '', 'g'))
    WHERE deleted_at IS NULL AND phone IS NOT NULL;
