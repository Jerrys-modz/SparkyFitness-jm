-- A max day or meet day: heavy singles that must not steer the next normal
-- workout's suggested weights.
ALTER TABLE public.exercise_preset_entries
  ADD COLUMN IF NOT EXISTS is_max_day boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.exercise_preset_entries.is_max_day IS 'Session logged from the max day planner; left out of progression and previous-set history, kept for records';
