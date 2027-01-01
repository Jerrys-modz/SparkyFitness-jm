-- Workouts Garmin Coach (an adaptive plan) scheduled, kept by the Garmin sync
-- so the training calendar shows them without asking Garmin on every read.
CREATE TABLE IF NOT EXISTS public.garmin_coach_workouts (
    user_id uuid NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
    workout_uuid text NOT NULL,
    workout_date date NOT NULL,
    name text NOT NULL,
    sport text,
    planned_minutes integer,
    is_hard boolean NOT NULL DEFAULT FALSE,
    synced_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, workout_date, workout_uuid),
    CONSTRAINT garmin_coach_workouts_minutes_check CHECK (planned_minutes > 0)
);

-- The course on Garmin Connect a race is run on.
ALTER TABLE public.races
    ADD COLUMN IF NOT EXISTS garmin_course_id bigint;
