import type { TFunction } from 'i18next';
import type {
  WidgetTemplate,
  WidgetTemplateKey,
} from '../constants/widgetBuilder';
import {
  WIDGET_NAME_MAX_LENGTH,
  DEFAULT_WIDGET_CHART_OPTIONS,
  isWidgetMetric,
  normalizeWidgetLayout,
  widgetMetricHistory,
  type WidgetAccent,
  type WidgetAction,
  type WidgetBackground,
  type WidgetChangePeriod,
  type WidgetChartOptions,
  type WidgetColor,
  type WidgetFamily,
  type WidgetLayout,
  type WidgetLayoutInput,
  type WidgetLayoutMetric,
  type WidgetMetric,
  type WidgetMetricKey,
  type WidgetSection,
  type WidgetStyle,
} from '@workspace/shared';

/** What the editor holds while a widget is being built. */
export interface WidgetDraft {
  name: string;
  family: WidgetFamily;
  style: WidgetStyle;
  metrics: WidgetLayoutMetric[];
  accent: WidgetColor;
  showTitle: boolean;
  standByFriendly: boolean;
  chart: WidgetChartOptions;
  /** The parts of a mixed widget; kept while another style is picked. */
  sections: WidgetSection[];
  actions: WidgetAction[];
  change?: WidgetChangePeriod;
  background?: WidgetBackground;
}

export function emptyWidgetDraft(): WidgetDraft {
  return {
    name: '',
    family: 'small',
    style: 'ring',
    metrics: [{ metric: 'calories_remaining' }],
    accent: 'blue',
    showTitle: true,
    standByFriendly: false,
    chart: DEFAULT_WIDGET_CHART_OPTIONS,
    sections: [],
    actions: [],
  };
}

export function draftFromLayout(layout: WidgetLayout): WidgetDraft {
  return {
    name: layout.name,
    family: layout.family,
    style: layout.style,
    metrics: layout.metrics,
    accent: layout.accent,
    showTitle: layout.showTitle,
    standByFriendly: layout.standByFriendly,
    chart: layout.chart ?? DEFAULT_WIDGET_CHART_OPTIONS,
    sections: layout.sections ?? [],
    actions: layout.actions ?? [],
    change: layout.change,
    background: layout.background,
  };
}

/**
 * Makes the style and metric list fit the family, as the widget itself will
 * draw it. Runs after every edit so what the person sees is what is saved. A
 * blank name is fine here (it only has to be filled in to save).
 */
export function reconcileWidgetDraft(draft: WidgetDraft): WidgetDraft {
  if (draft.metrics.length === 0) return draft;
  const normalized = normalizeWidgetLayout({
    ...draft,
    id: 'draft',
    name: draft.name.trim() || 'Widget',
  });
  return {
    ...draft,
    style: normalized.style,
    metrics: normalized.metrics,
    sections: normalized.sections ?? [],
    actions: normalized.actions ?? [],
  };
}

/** Turns a button on or off, in the order they were picked. */
export function toggleDraftAction(
  draft: WidgetDraft,
  action: WidgetAction
): WidgetDraft {
  return reconcileWidgetDraft({
    ...draft,
    actions: draft.actions.includes(action)
      ? draft.actions.filter((a) => a !== action)
      : [...draft.actions, action],
  });
}

/** Changes one part of a mixed widget. */
export function updateDraftSection(
  draft: WidgetDraft,
  index: number,
  change: (section: WidgetSection) => WidgetSection
): WidgetDraft {
  return reconcileWidgetDraft({
    ...draft,
    sections: draft.sections.map((s, i) => (i === index ? change(s) : s)),
  });
}

/** Swaps a part with the one before it. */
export function moveDraftSectionUp(
  draft: WidgetDraft,
  index: number
): WidgetDraft {
  const moved = draft.sections[index];
  const above = draft.sections[index - 1];
  if (!moved || !above) return draft;
  const sections = [...draft.sections];
  sections[index - 1] = moved;
  sections[index] = above;
  return reconcileWidgetDraft({ ...draft, sections });
}

export function setDraftFamily(
  draft: WidgetDraft,
  family: WidgetFamily
): WidgetDraft {
  return reconcileWidgetDraft({ ...draft, family });
}

/**
 * Adds a metric, or removes it when it is already there. The last metric
 * cannot be removed and a full family cannot take another, so the list is
 * never empty and never longer than the widget can show.
 */
export function toggleDraftMetric<
  T extends { style: WidgetStyle; metrics: WidgetLayoutMetric[] },
>(
  draft: T,
  metric: WidgetMetricKey,
  max: number,
  /** What the app calls a `report:` number; the built-in ones have names. */
  name?: string
): T {
  if (draft.metrics.some((m) => m.metric === metric)) {
    if (draft.metrics.length <= 1) return draft;
    return {
      ...draft,
      metrics: draft.metrics.filter((m) => m.metric !== metric),
    };
  }
  if (draft.metrics.length >= max) return draft;
  if (!canShowDraftMetric(draft, metric)) return draft;
  return {
    ...draft,
    metrics: [...draft.metrics, name ? { metric, name } : { metric }],
  };
}

/** Whether a number can go on the widget: a chart needs one with a history. */
export function canShowDraftMetric(
  draft: Pick<WidgetDraft, 'style'>,
  metric: WidgetMetricKey
): boolean {
  return draft.style !== 'chart' || widgetMetricHistory(metric) !== null;
}

/** Whether the draft draws a saved custom report instead of its numbers. */
export function draftShowsReport(draft: WidgetDraft): boolean {
  return draft.style === 'chart' && draft.chart.reportId !== undefined;
}

/** Gives a number its own color, or takes it away again. */
export function setDraftMetricAccent<
  T extends { metrics: WidgetLayoutMetric[] },
>(draft: T, metric: WidgetMetricKey, accent: WidgetColor | undefined): T {
  return {
    ...draft,
    metrics: draft.metrics.map((m) =>
      m.metric === metric ? { ...m, accent } : m
    ),
  };
}

/**
 * Sets (or clears) the custom label of a number. The text is kept as typed
 * while editing, so a space between two words survives; it is trimmed when
 * saved (`draftToInput`).
 */
export function setDraftMetricLabel<
  T extends { metrics: WidgetLayoutMetric[] },
>(draft: T, metric: WidgetMetricKey, label: string): T {
  return {
    ...draft,
    metrics: draft.metrics.map((m) =>
      m.metric === metric ? { ...m, label } : m
    ),
  };
}

const cleanMetrics = (
  metrics: readonly WidgetLayoutMetric[]
): WidgetLayoutMetric[] =>
  metrics.map(({ metric, label, name, accent }) => {
    const trimmed = label?.trim();
    return {
      metric,
      ...(trimmed ? { label: trimmed } : {}),
      ...(name ? { name } : {}),
      ...(accent ? { accent } : {}),
    };
  });

/** The draft as a saveable layout: trimmed name, and only labels that say something. */
export function draftToInput(
  draft: WidgetDraft
): Omit<WidgetLayoutInput, 'id'> {
  return {
    ...draft,
    name: draft.name.trim(),
    metrics: cleanMetrics(draft.metrics),
    sections:
      draft.sections.length > 0
        ? draft.sections.map((section) => ({
            ...section,
            metrics: cleanMetrics(section.metrics),
          }))
        : undefined,
  };
}

/** A name for a copy of a widget, cut to the longest name allowed. */
export function capWidgetName(name: string): string {
  return Array.from(name.trim()).slice(0, WIDGET_NAME_MAX_LENGTH).join('');
}

export function draftIsValid(draft: WidgetDraft): boolean {
  return draft.name.trim().length > 0 && draft.metrics.length > 0;
}

// Labels. Each key is written out so the i18n audit can see it.

export function widgetMetricLabels(t: TFunction): Record<WidgetMetric, string> {
  return {
    calories_remaining: t('widgets.metrics.calories_remaining', {
      defaultValue: 'Calories left',
    }),
    calories_eaten: t('widgets.metrics.calories_eaten', {
      defaultValue: 'Calories eaten',
    }),
    calories_burned: t('widgets.metrics.calories_burned', {
      defaultValue: 'Calories burned',
    }),
    calorie_goal: t('widgets.metrics.calorie_goal', {
      defaultValue: 'Calorie goal',
    }),
    protein: t('widgets.metrics.protein', { defaultValue: 'Protein' }),
    carbs: t('widgets.metrics.carbs', { defaultValue: 'Carbs' }),
    fat: t('widgets.metrics.fat', { defaultValue: 'Fat' }),
    water: t('widgets.metrics.water', { defaultValue: 'Water' }),
    weight: t('widgets.metrics.weight', { defaultValue: 'Weight' }),
    steps: t('widgets.metrics.steps', { defaultValue: 'Steps' }),
    sleep_duration: t('widgets.metrics.sleep_duration', {
      defaultValue: 'Sleep',
    }),
    resting_heart_rate: t('widgets.metrics.resting_heart_rate', {
      defaultValue: 'Resting heart rate',
    }),
    heart_rate: t('widgets.metrics.heart_rate', {
      defaultValue: 'Average heart rate',
    }),
    exercise_minutes: t('widgets.metrics.exercise_minutes', {
      defaultValue: 'Exercise minutes',
    }),
    fasting_elapsed: t('widgets.metrics.fasting_elapsed', {
      defaultValue: 'Fasting timer',
    }),
    logging_streak: t('widgets.metrics.logging_streak', {
      defaultValue: 'Logging streak',
    }),
  };
}

/** A number's name without the person's own label: the app's, else the one saved with it. */
export function widgetMetricName(
  { metric, name }: Pick<WidgetLayoutMetric, 'metric' | 'name'>,
  labels: Record<WidgetMetric, string>
): string {
  return isWidgetMetric(metric) ? labels[metric] : (name ?? '');
}

export function widgetFamilyLabels(t: TFunction): Record<WidgetFamily, string> {
  return {
    small: t('widgets.families.small', { defaultValue: 'Small' }),
    medium: t('widgets.families.medium', { defaultValue: 'Medium' }),
    large: t('widgets.families.large', { defaultValue: 'Large' }),
    lockCircular: t('widgets.families.lockCircular', {
      defaultValue: 'Lock Screen circle',
    }),
    lockRectangular: t('widgets.families.lockRectangular', {
      defaultValue: 'Lock Screen rectangle',
    }),
    lockInline: t('widgets.families.lockInline', {
      defaultValue: 'Lock Screen line',
    }),
  };
}

export function widgetStyleLabels(t: TFunction): Record<WidgetStyle, string> {
  return {
    ring: t('widgets.styles.ring', { defaultValue: 'Ring' }),
    rings: t('widgets.styles.rings', { defaultValue: 'Rings' }),
    bars: t('widgets.styles.bars', { defaultValue: 'Bars' }),
    list: t('widgets.styles.list', { defaultValue: 'List' }),
    grid: t('widgets.styles.grid', { defaultValue: 'Grid' }),
    value: t('widgets.styles.value', { defaultValue: 'Big number' }),
    chart: t('widgets.styles.chart', { defaultValue: 'Chart' }),
    mixed: t('widgets.styles.mixed', { defaultValue: 'Mixed' }),
  };
}

export function widgetActionLabels(t: TFunction): Record<WidgetAction, string> {
  return {
    add_water: t('widgets.actions.addWater', { defaultValue: 'Add water' }),
    remove_water: t('widgets.actions.removeWater', {
      defaultValue: 'Remove water',
    }),
    fast: t('widgets.actions.fast', { defaultValue: 'Start or end fast' }),
    scan_food: t('widgets.actions.scanFood', { defaultValue: 'Scan food' }),
    log_food: t('widgets.actions.logFood', { defaultValue: 'Log food' }),
    take_dose: t('widgets.actions.takeDose', {
      defaultValue: 'Next dose taken',
    }),
  };
}

export function widgetAccentLabels(t: TFunction): Record<WidgetAccent, string> {
  return {
    blue: t('widgets.accents.blue', { defaultValue: 'Blue' }),
    green: t('widgets.accents.green', { defaultValue: 'Green' }),
    orange: t('widgets.accents.orange', { defaultValue: 'Orange' }),
    red: t('widgets.accents.red', { defaultValue: 'Red' }),
    purple: t('widgets.accents.purple', { defaultValue: 'Purple' }),
    teal: t('widgets.accents.teal', { defaultValue: 'Teal' }),
    pink: t('widgets.accents.pink', { defaultValue: 'Pink' }),
    gray: t('widgets.accents.gray', { defaultValue: 'Gray' }),
  };
}

/**
 * The draft with a template's size, style, numbers and color applied. The
 * person's own name and title/StandBy choices are kept; a blank name takes
 * the template's.
 */
export function applyWidgetTemplate(
  draft: WidgetDraft,
  template: WidgetTemplate,
  templateName: string
): WidgetDraft {
  return reconcileWidgetDraft({
    ...draft,
    name: draft.name.trim() ? draft.name : templateName,
    family: template.family,
    style: template.style,
    metrics: template.metrics.map((metric) => ({ metric })),
    accent: template.accent,
    chart: { ...DEFAULT_WIDGET_CHART_OPTIONS, ...template.chart },
    sections: template.sections ? [...template.sections] : draft.sections,
    actions: [...(template.actions ?? [])],
  });
}

export function widgetTemplateLabels(
  t: TFunction
): Record<WidgetTemplateKey, string> {
  return {
    caloriesLeft: t('widgets.templates.caloriesLeft', {
      defaultValue: 'Calories ring',
    }),
    macros: t('widgets.templates.macros', { defaultValue: 'Macros' }),
    macroRings: t('widgets.templates.macroRings', {
      defaultValue: 'Macro rings',
    }),
    fitnessRings: t('widgets.templates.fitnessRings', {
      defaultValue: 'Fitness rings',
    }),
    dailySummary: t('widgets.templates.dailySummary', {
      defaultValue: 'Daily summary',
    }),
    hydration: t('widgets.templates.hydration', {
      defaultValue: 'Hydration',
    }),
    fasting: t('widgets.templates.fasting', { defaultValue: 'Fasting clock' }),
    activity: t('widgets.templates.activity', { defaultValue: 'Activity' }),
    lockCalories: t('widgets.templates.lockCalories', {
      defaultValue: 'Lock Screen calories',
    }),
    lockGlance: t('widgets.templates.lockGlance', {
      defaultValue: 'Lock Screen glance',
    }),
    weightTrend: t('widgets.templates.weightTrend', {
      defaultValue: 'Weight trend',
    }),
    stepsWeek: t('widgets.templates.stepsWeek', {
      defaultValue: 'Steps this week',
    }),
    dayBoard: t('widgets.templates.dayBoard', {
      defaultValue: 'Day board',
    }),
  };
}
