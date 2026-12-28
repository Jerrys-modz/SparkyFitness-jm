-- For databases that ran 20261228150000 before it created these indexes.
CREATE INDEX IF NOT EXISTS idx_meal_plans_logged_food_entry_id
  ON public.meal_plans (logged_food_entry_id)
  WHERE logged_food_entry_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_meal_plans_logged_food_entry_meal_id
  ON public.meal_plans (logged_food_entry_meal_id)
  WHERE logged_food_entry_meal_id IS NOT NULL;
