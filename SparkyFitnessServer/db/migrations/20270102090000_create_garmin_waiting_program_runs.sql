-- Migration: Garmin runs waiting to complete a run program workout.
-- Date: 2027-01-02
--
-- A synced run can finish the run program's due workout, but only the owner can
-- see the program. A run brought in by someone with diary access, or one whose
-- write met a lock or an error, waits here until the owner's next sync or look
-- at the program (#4575). The row goes once the run was checked, or with the
-- diary entry.

CREATE TABLE IF NOT EXISTS public.garmin_waiting_program_runs (
    exercise_entry_id UUID PRIMARY KEY
        REFERENCES public.exercise_entries(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
    activity_name TEXT NOT NULL,
    run_day DATE NOT NULL,
    started_at TEXT NOT NULL,
    minutes DOUBLE PRECISION NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_garmin_waiting_program_runs_user
    ON public.garmin_waiting_program_runs (user_id);
