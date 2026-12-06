-- Phase 2: Sequential patient code generator and search indexes

CREATE SEQUENCE IF NOT EXISTS patient_code_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Ensure sequence advances past any existing PAT-XXXX rows if already seeded
SELECT setval(
    'patient_code_seq',
    GREATEST(
        1,
        COALESCE(
            (
                SELECT MAX(SUBSTRING(patient_code FROM '^PAT-([0-9]+)$')::bigint)
                FROM patients
                WHERE patient_code ~ '^PAT-[0-9]+$'
            ),
            0
        )
    ),
    EXISTS (SELECT 1 FROM patients WHERE patient_code ~ '^PAT-[0-9]+$')
);

CREATE INDEX IF NOT EXISTS ix_patients_created_at
    ON patients (created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_patients_phone
    ON patients (phone)
    WHERE deleted_at IS NULL AND phone IS NOT NULL;
