-- Phase 4 PRD: Visits table and Invoice/Line-Item/Payment schema extensions.
-- Preserves all existing migrations (001-006) and existing data.

-- ─── 1. Visit Code Sequence & Visits Table ───────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS visit_code_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE IF NOT EXISTS visits (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    visit_code      varchar(64) NOT NULL UNIQUE
        DEFAULT ('VIS-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || LPAD(nextval('visit_code_seq')::text, 6, '0')),
    appointment_id  uuid NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE RESTRICT,
    patient_id      uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    doctor_id       uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    visited_at      timestamptz NOT NULL DEFAULT now(),
    status          varchar(32) NOT NULL DEFAULT 'COMPLETED'
        CHECK (status IN ('COMPLETED')),
    summary         text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
    updated_by      uuid REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_visits_doctor_visited_at
    ON visits (doctor_id, visited_at DESC);

CREATE INDEX IF NOT EXISTS ix_visits_patient_visited_at
    ON visits (patient_id, visited_at DESC);

-- Backfill visits for any already-COMPLETED appointments
INSERT INTO visits (
    visit_code,
    appointment_id,
    patient_id,
    doctor_id,
    visited_at,
    status,
    created_by,
    updated_by
)
SELECT
    'VIS-' || TO_CHAR(COALESCE(a.updated_at, a.created_at) AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || LPAD(nextval('visit_code_seq')::text, 6, '0'),
    a.id,
    a.patient_id,
    a.doctor_id,
    COALESCE(a.updated_at, a.created_at, now()),
    'COMPLETED',
    COALESCE(a.updated_by, a.created_by),
    COALESCE(a.updated_by, a.created_by)
FROM appointments a
WHERE a.status = 'COMPLETED'
  AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.appointment_id = a.id);

-- ─── 2. Extend Invoices Table ────────────────────────────────────────────────
ALTER TABLE invoices
    ADD COLUMN IF NOT EXISTS visit_id        uuid REFERENCES visits(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS invoice_date    date,
    ADD COLUMN IF NOT EXISTS due_date        date,
    ADD COLUMN IF NOT EXISTS currency_code   char(3) NOT NULL DEFAULT 'INR',
    ADD COLUMN IF NOT EXISTS discount_type   varchar(16)
        CHECK (discount_type IS NULL OR discount_type IN ('FIXED', 'PERCENT')),
    ADD COLUMN IF NOT EXISTS discount_value  numeric(12, 2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
    ADD COLUMN IF NOT EXISTS tax_rate        numeric(7, 4) CHECK (tax_rate IS NULL OR (tax_rate >= 0 AND tax_rate <= 100)),
    ADD COLUMN IF NOT EXISTS balance_amount  numeric(12, 2) NOT NULL DEFAULT 0 CHECK (balance_amount >= 0),
    ADD COLUMN IF NOT EXISTS invoice_status  varchar(32) NOT NULL DEFAULT 'ISSUED'
        CHECK (invoice_status IN ('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID')),
    ADD COLUMN IF NOT EXISTS voided_at       timestamptz,
    ADD COLUMN IF NOT EXISTS voided_by       uuid REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS void_reason     text;

-- Backfill new columns on existing invoices
UPDATE invoices i
SET
    visit_id = COALESCE(
        i.visit_id,
        (SELECT v.id FROM visits v WHERE v.appointment_id = i.appointment_id LIMIT 1)
    ),
    invoice_date = COALESCE(i.invoice_date, i.visit_date, (i.issued_at AT TIME ZONE 'Asia/Kolkata')::date),
    discount_type = COALESCE(i.discount_type, CASE WHEN i.discount_amount > 0 THEN 'FIXED' ELSE NULL END),
    discount_value = CASE WHEN i.discount_amount > 0 AND i.discount_value = 0 THEN i.discount_amount ELSE i.discount_value END,
    balance_amount = CASE
        WHEN i.payment_status = 'CANCELLED' THEN 0
        ELSE GREATEST(i.total_amount - (i.paid_amount - i.refunded_amount), 0)
    END,
    invoice_status = CASE
        WHEN i.payment_status = 'CANCELLED' THEN 'VOID'
        WHEN i.payment_status = 'PAID' THEN 'PAID'
        WHEN i.payment_status = 'PARTIAL' THEN 'PARTIALLY_PAID'
        ELSE 'ISSUED'
    END
WHERE i.invoice_date IS NULL
   OR (i.appointment_id IS NOT NULL AND i.visit_id IS NULL);

ALTER TABLE invoices
    ALTER COLUMN invoice_date SET NOT NULL,
    ALTER COLUMN invoice_date SET DEFAULT ((NOW() AT TIME ZONE 'Asia/Kolkata')::date);

CREATE UNIQUE INDEX IF NOT EXISTS ix_invoices_active_visit
    ON invoices (visit_id)
    WHERE visit_id IS NOT NULL AND invoice_status <> 'VOID' AND payment_status <> 'CANCELLED';

-- ─── 3. Extend Invoice Line Items ────────────────────────────────────────────
ALTER TABLE invoice_line_items
    ALTER COLUMN quantity TYPE numeric(12, 3);

ALTER TABLE invoice_line_items
    ADD COLUMN IF NOT EXISTS line_subtotal   numeric(12, 2) NOT NULL DEFAULT 0 CHECK (line_subtotal >= 0),
    ADD COLUMN IF NOT EXISTS discount_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    ADD COLUMN IF NOT EXISTS tax_rate        numeric(7, 4) CHECK (tax_rate IS NULL OR (tax_rate >= 0 AND tax_rate <= 100)),
    ADD COLUMN IF NOT EXISTS tax_amount      numeric(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0);

UPDATE invoice_line_items
SET line_subtotal = line_total
WHERE line_subtotal = 0 AND line_total > 0;

-- ─── 4. Extend Payments Table ────────────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS payment_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER TABLE payments
    ADD COLUMN IF NOT EXISTS payment_number varchar(64),
    ADD COLUMN IF NOT EXISTS received_by    uuid REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS updated_at     timestamptz NOT NULL DEFAULT now();

DO $$
DECLARE
    rec RECORD;
    seq_val bigint;
BEGIN
    FOR rec IN
        SELECT id, paid_at, created_by
        FROM payments
        WHERE payment_number IS NULL
        ORDER BY paid_at ASC, id ASC
    LOOP
        seq_val := nextval('payment_number_seq');
        UPDATE payments
        SET
            payment_number = 'PAY-' || TO_CHAR(rec.paid_at AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || LPAD(seq_val::text, 6, '0'),
            received_by = COALESCE(received_by, rec.created_by)
        WHERE id = rec.id;
    END LOOP;
END $$;

ALTER TABLE payments
    ALTER COLUMN payment_number SET NOT NULL,
    ALTER COLUMN payment_number SET DEFAULT (
        'PAY-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || LPAD(nextval('payment_number_seq')::text, 6, '0')
    );

CREATE UNIQUE INDEX IF NOT EXISTS ix_payments_payment_number
    ON payments (payment_number);
