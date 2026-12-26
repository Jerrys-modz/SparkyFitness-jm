-- The strength of one unit (10 mg per tablet) at the time a dose was logged, beside the
-- amount taken. Without it a move from 10 mg to 20 mg tablets left no trace in the log.
-- Doses logged before this keep NULL: their strength then is not known.
ALTER TABLE public.medication_entries
  ADD COLUMN IF NOT EXISTS strength_value_snapshot numeric,
  ADD COLUMN IF NOT EXISTS strength_unit_snapshot character varying(20);

COMMENT ON COLUMN public.medication_entries.strength_value_snapshot IS 'Strength of one unit when the dose was logged, copied by the server from the medication. NULL when not known.';
COMMENT ON COLUMN public.medication_entries.strength_unit_snapshot IS 'Unit of strength_value_snapshot, such as mg.';
