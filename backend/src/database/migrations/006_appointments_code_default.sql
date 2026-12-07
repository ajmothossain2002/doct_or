-- Provide a safe database default for appointment_code when rows are inserted without explicitly supplying a code.
ALTER TABLE appointments
    ALTER COLUMN appointment_code
    SET DEFAULT (
        'APT-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' || LPAD(nextval('appointment_code_seq')::text, 6, '0')
    );
