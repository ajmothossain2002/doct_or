-- Phase 4: Invoicing, Line Items, and Payments / Refunds

CREATE SEQUENCE IF NOT EXISTS invoice_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE IF NOT EXISTS invoices (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number   varchar(64) NOT NULL UNIQUE,
    appointment_id   uuid REFERENCES appointments(id) ON DELETE RESTRICT,
    doctor_id        uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    patient_id       uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    visit_date       date NOT NULL,
    subtotal_amount  numeric(12, 2) NOT NULL CHECK (subtotal_amount >= 0),
    discount_amount  numeric(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    tax_amount       numeric(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
    total_amount     numeric(12, 2) NOT NULL CHECK (total_amount >= 0),
    paid_amount      numeric(12, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
    refunded_amount  numeric(12, 2) NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
    payment_status   varchar(32) NOT NULL DEFAULT 'UNPAID'
        CHECK (payment_status IN ('UNPAID', 'PARTIAL', 'PAID', 'REFUNDED', 'CANCELLED')),
    notes            text,
    issued_at        timestamptz NOT NULL DEFAULT now(),
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    created_by       uuid REFERENCES users(id) ON DELETE SET NULL,
    updated_by       uuid REFERENCES users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ix_invoices_active_appointment
    ON invoices (appointment_id)
    WHERE appointment_id IS NOT NULL AND payment_status <> 'CANCELLED';

CREATE INDEX IF NOT EXISTS ix_invoices_doctor_visit
    ON invoices (doctor_id, visit_date DESC, issued_at DESC);

CREATE INDEX IF NOT EXISTS ix_invoices_patient_id
    ON invoices (patient_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS ix_invoices_payment_status
    ON invoices (payment_status);

CREATE TABLE IF NOT EXISTS invoice_line_items (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id  uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    description varchar(255) NOT NULL,
    quantity    integer NOT NULL CHECK (quantity > 0),
    unit_price  numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
    line_total  numeric(12, 2) NOT NULL CHECK (line_total >= 0),
    sort_order  integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS ix_invoice_line_items_invoice_id
    ON invoice_line_items (invoice_id, sort_order);

CREATE TABLE IF NOT EXISTS payments (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id       uuid NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
    doctor_id        uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    patient_id       uuid NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    entry_type       varchar(20) NOT NULL CHECK (entry_type IN ('PAYMENT', 'REFUND')),
    amount           numeric(12, 2) NOT NULL CHECK (amount > 0),
    payment_method   varchar(32) NOT NULL
        CHECK (payment_method IN ('CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'OTHER')),
    reference_number varchar(128),
    paid_at          timestamptz NOT NULL DEFAULT now(),
    notes            text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    created_by       uuid REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS ix_payments_doctor_paid_at
    ON payments (doctor_id, paid_at DESC);

CREATE INDEX IF NOT EXISTS ix_payments_invoice_id
    ON payments (invoice_id, paid_at DESC);
