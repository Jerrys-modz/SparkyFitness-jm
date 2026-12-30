-- Migration: Create garmin_records (what Garmin Connect keeps beside the daily metrics)

-- One row per personal record, badge, ECG recording, Health Snapshot, day of
-- acclimation and so on. `record_key` is Garmin's own identity of the thing, so
-- a later sync updates the row. `data` follows garminRecordInputSchema in
-- shared; `detail` holds an ECG's trace, read only when it is opened.
-- Owner-only in rls_policies.sql.
CREATE TABLE IF NOT EXISTS public.garmin_records (
    id UUID DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
    kind VARCHAR(40) NOT NULL,
    record_key VARCHAR(200) NOT NULL,
    entry_date DATE,
    recorded_at TIMESTAMPTZ,
    data JSONB NOT NULL,
    detail JSONB,
    source VARCHAR(50) NOT NULL DEFAULT 'garmin',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT garmin_records_user_kind_key UNIQUE (user_id, kind, record_key)
);

CREATE INDEX IF NOT EXISTS idx_garmin_records_user_date
    ON public.garmin_records (user_id, entry_date);
