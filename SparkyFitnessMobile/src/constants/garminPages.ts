import type { ChoiceFeatureKey } from '@workspace/shared';

/**
 * The pages of the Garmin watch app, in the order it ships with. The strings
 * are wire values: the watch maps each one onto a page of its own
 * (`targets/garmin/source/PageFactory.mc`), so renaming one here alone makes
 * the watch drop it. A saved order is reconciled against this array
 * (`resolveKeyOrder`), so a page added later shows up at the end.
 */
export const GARMIN_PAGE_KEYS = [
  'goals',
  'water',
  'fasting',
  'steps',
  'weight',
  'sleep',
  'exercise',
  'meds',
  'trend',
  'workout',
] as const;

export type GarminPageKey = (typeof GARMIN_PAGE_KEYS)[number];

/** The optional feature (#3487) a page belongs to; off, the page leaves the watch. */
export const GARMIN_PAGE_FEATURES: Partial<
  Record<GarminPageKey, ChoiceFeatureKey>
> = {
  meds: 'medications',
};

type Translator = (key: string, options: { defaultValue: string }) => string;

/** A page's name as Settings → Garmin lists it. */
export const GARMIN_PAGE_LABELS: Record<
  GarminPageKey,
  (t: Translator) => string
> = {
  goals: (t) => t('garminSettings.pages.goals', { defaultValue: 'Goals' }),
  water: (t) => t('garminSettings.pages.water', { defaultValue: 'Water' }),
  fasting: (t) =>
    t('garminSettings.pages.fasting', { defaultValue: 'Fasting' }),
  steps: (t) => t('garminSettings.pages.steps', { defaultValue: 'Steps' }),
  weight: (t) => t('garminSettings.pages.weight', { defaultValue: 'Weight' }),
  sleep: (t) => t('garminSettings.pages.sleep', { defaultValue: 'Sleep' }),
  exercise: (t) =>
    t('garminSettings.pages.exercise', { defaultValue: 'Exercise' }),
  meds: (t) => t('garminSettings.pages.meds', { defaultValue: 'Medications' }),
  trend: (t) =>
    t('garminSettings.pages.trend', { defaultValue: 'Weight trend' }),
  workout: (t) =>
    t('garminSettings.pages.workout', { defaultValue: 'Workout' }),
};
