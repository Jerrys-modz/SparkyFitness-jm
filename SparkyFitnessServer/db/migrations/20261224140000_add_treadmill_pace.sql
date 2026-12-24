-- The pace a person sets on the treadmill belt, for Garmin treadmill runs: the
-- watch guesses the distance of each lap from arm swing. NULL is off.

ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS garmin_treadmill_pace_sec_per_km NUMERIC(8,4);
ALTER TABLE public.user_preferences
  DROP CONSTRAINT IF EXISTS chk_garmin_treadmill_pace;
ALTER TABLE public.user_preferences
  ADD CONSTRAINT chk_garmin_treadmill_pace
  CHECK (garmin_treadmill_pace_sec_per_km BETWEEN 120 AND 1500);

-- The pace a synced run was worked out with, so a later sync of the same run
-- gives the same distances after the setting changes. NULL: not applied.
ALTER TABLE public.exercise_entries
  ADD COLUMN IF NOT EXISTS treadmill_pace_sec_per_km NUMERIC(8,4);
