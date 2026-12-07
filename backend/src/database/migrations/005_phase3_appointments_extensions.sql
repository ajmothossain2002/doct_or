-- Phase 3 PRD: Extend appointments table with appointment_code and cancellation tracking.
-- Preserves all existing migrations (001-004) and existing records.

CREATE SEQUENCE IF NOT EXISTS appointment_code_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE appointments
    ADD COLUMN IF NOT EXISTS appointment_code    varchar(64),
    ADD COLUMN IF NOT EXISTS cancellation_reason text,
    ADD COLUMN IF NOT EXISTS cancelled_at        timestamptz,
    ADD COLUMN IF NOT EXISTS cancelled_by        uuid REFERENCES users(id) ON DELETE SET NULL;

-- Backfill any existing rows lacking an appointment_code
DO $$
DECLARE
    rec RECORD;
    seq_val bigint;
BEGIN
    FOR rec IN
        SELECT id, created_at
        FROM appointments
        WHERE appointment_code IS NULL
        ORDER BY created_at ASC, id ASC
    LOOP
        seq_val := nextval('appointment_code_seq');
        UPDATE appointments
        SET appointment_code = 'APT-' || TO_CHAR(rec.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || LPAD(seq_val::text, 6, '0')
        WHERE id = rec.id;
    END LOOP;
END $$;

ALTER TABLE appointments
    ALTER COLUMN appointment_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ix_appointments_code
    ON appointments (appointment_code);

CREATE INDEX IF NOT EXISTS ix_appointments_status_date
    ON appointments (status, appointment_date, start_time);
