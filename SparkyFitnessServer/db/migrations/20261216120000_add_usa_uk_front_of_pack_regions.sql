-- Adds the United States (FDA proposed "Nutrition Info" box) and the United
-- Kingdom (traffic light) to the front-of-pack label choice. Both rate
-- nutrients as low, medium or high, computed on read. Also stores each
-- person's own thresholds for those ratings.
-- Re-runnable: every CHECK on the column is replaced by one named constraint.

DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'public.user_preferences'::regclass
       AND contype = 'c'
       AND pg_get_constraintdef(oid) LIKE '%front_of_pack_region%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.user_preferences DROP CONSTRAINT %I',
      constraint_name
    );
  END LOOP;
END $$;

ALTER TABLE public.user_preferences
  ADD CONSTRAINT user_preferences_front_of_pack_region_check
    CHECK (front_of_pack_region IN ('none', 'brazil', 'chile', 'mexico', 'usa', 'uk'));

COMMENT ON COLUMN public.user_preferences.front_of_pack_region IS
  'Front-of-pack label shown on foods: none, brazil, chile or mexico ("high in" warnings), usa (FDA proposed Nutrition Info box) or uk (traffic light).';

-- A person's own Low/High cut-offs for the US and UK ratings, stored as a
-- partial override of the published thresholds ({} = the published ones).
-- The apps re-rate the server's amounts with it; validated by the shared
-- nutrientLevelThresholdOverridesSchema on write.
ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS nutrient_level_thresholds jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.user_preferences.nutrient_level_thresholds IS
  'The person''s own US/UK nutrient level thresholds, a partial override of the published ones; {} uses the published thresholds.';
