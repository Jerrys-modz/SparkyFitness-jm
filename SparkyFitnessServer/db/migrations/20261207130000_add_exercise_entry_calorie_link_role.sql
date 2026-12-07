-- Which side of a calorie link an entry is, for a link between two synced
-- workouts (the same run from Apple Health and Garmin).
--
-- A link between a workout logged in SparkyFitness (or Hevy) and a synced one
-- reads its sides from the source, so calorie_link_role stays NULL there.
-- Two synced entries have no such difference, so the link stores it:
-- 'primary' is the side `sparkyfitness`, `average` and `custom` count,
-- 'secondary' the side `synced` counts. Cleared with the link.
ALTER TABLE public.exercise_entries ADD COLUMN IF NOT EXISTS calorie_link_role text;
ALTER TABLE public.exercise_entries DROP CONSTRAINT IF EXISTS chk_exercise_entries_calorie_link_role;
ALTER TABLE public.exercise_entries
  ADD CONSTRAINT chk_exercise_entries_calorie_link_role
  CHECK (
    calorie_link_role IS NULL
    OR (calorie_link_id IS NOT NULL AND calorie_link_role IN ('primary', 'secondary'))
  );
