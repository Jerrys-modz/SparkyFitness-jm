-- Adds the United States (FDA proposed "Nutrition Info" box) and the United
-- Kingdom (traffic light) to the front-of-pack label choice. Both rate
-- nutrients as low, medium or high, computed on read; nothing else is stored.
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
