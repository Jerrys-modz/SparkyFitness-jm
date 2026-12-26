-- The belt pace a person gave a synced treadmill run: the watch guesses the
-- distance of each lap from arm swing. Kept so that a later sync of the same
-- run gives the same distances. NULL: the watch's own laps.

ALTER TABLE public.exercise_entries
  ADD COLUMN IF NOT EXISTS treadmill_pace_sec_per_km NUMERIC(8,4);
