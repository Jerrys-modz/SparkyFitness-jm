import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  hasNoMeasuredExpenditure,
  type AdaptiveTdeeRangeRow,
  type WeightTrendOptions,
} from '@workspace/shared';
import type { HealthTrendKey } from '../constants/healthTrends';
import type {
  CaloriesTrendSeries,
  HeartRateTrendSeries,
  SleepTrendSeries,
} from '../hooks/useHealthTrends';
import type {
  StepsDataPoint,
  WeightDataPoint,
} from '../hooks/useMeasurementsRange';
import type { MoodDataPoint } from '../hooks/useMood';
import type {
  BloodPressureTrendPoint,
  HealthTrendDateRange,
  HealthTrendSeries,
  HydrationDataPoint,
  Vo2MaxDataPoint,
} from '../types/healthTrends';
import BloodPressureLineChart from './BloodPressureLineChart';
import CaloriesBarChart from './CaloriesBarChart';
import ExpenditureLineChart from './ExpenditureLineChart';
import HeartRateLineChart from './HeartRateLineChart';
import HydrationBarChart from './HydrationBarChart';
import MoodLineChart from './MoodLineChart';
import SleepTimelineChart from './SleepTimelineChart';
import StepsBarChart from './StepsBarChart';
import Vo2MaxLineChart from './Vo2MaxLineChart';
import WeightLineChart from './WeightLineChart';

/** Everything the Dashboard's trend views draw from, shared by the pager and the tiles. */
export type HealthTrendsData = {
  steps: HealthTrendSeries<StepsDataPoint> & {
    stepsGoals?: (number | null)[];
  };
  weight: HealthTrendSeries<WeightDataPoint>;
  sleep: SleepTrendSeries;
  hydration: HealthTrendSeries<HydrationDataPoint>;
  calories: CaloriesTrendSeries;
  heartRate?: HeartRateTrendSeries;
  /** Optional so a caller that predates the trend still renders; absent reads as no data. */
  vo2max?: HealthTrendSeries<Vo2MaxDataPoint>;
  /** Optional so a caller that predates the trend still renders; absent reads as no data. */
  mood?: HealthTrendSeries<MoodDataPoint>;
  /** Optional so a caller that predates the trend still renders; absent reads as no data. */
  bloodPressure?: HealthTrendSeries<BloodPressureTrendPoint>;
  expenditure?: HealthTrendSeries<AdaptiveTdeeRangeRow>;
  /** The window every graph plots, unless `ranges` gives one its own. */
  range: HealthTrendDateRange;
  /** A graph's own window, overriding `range`. */
  ranges?: Partial<Record<HealthTrendKey, HealthTrendDateRange>>;
  weightUnit: string;
  waterUnit: string;
  /** The live target weight. `target_weight` has no per-day history anywhere in the
   * schema (a single scalar profile field), so this stays a flat line across the whole
   * window by necessity -- there is nothing to step between. */
  weightGoal?: number | null;
  /** How the weight trend is smoothed (the account's choice); the 7-day average when absent. */
  weightTrendOptions?: WeightTrendOptions;
  /** The resolved hydration goal for each day in the window, same order as
   * `hydration.data`, stepping to a new value on the day it actually changed. */
  hydrationGoals?: (number | null)[];
  /** The resolved calorie goal for each day in the window, same order as
   * `calories.data`, stepping to a new value on the day it actually changed. */
  calorieGoals?: (number | null)[];
};

export const NO_VO2MAX: HealthTrendSeries<Vo2MaxDataPoint> = {
  data: [],
  isLoading: false,
  isError: false,
};

export const NO_HEART_RATE: HeartRateTrendSeries = {
  data: [],
  isLoading: false,
  isError: false,
  averageRestingHr: null,
  minRestingHr: null,
  maxRestingHr: null,
};

export const NO_MOOD: HealthTrendSeries<MoodDataPoint> = {
  data: [],
  isLoading: false,
  isError: false,
};

export const NO_BLOOD_PRESSURE: HealthTrendSeries<BloodPressureTrendPoint> = {
  data: [],
  isLoading: false,
  isError: false,
};

export const NO_EXPENDITURE: HealthTrendSeries<AdaptiveTdeeRangeRow> = {
  data: [],
  isLoading: false,
  isError: false,
};

export const rangeForTrend = (
  data: Pick<HealthTrendsData, 'range' | 'ranges'>,
  key: HealthTrendKey
): HealthTrendDateRange => data.ranges?.[key] ?? data.range;

const shouldShowTrend = <TPoint,>(series: HealthTrendSeries<TPoint>): boolean =>
  series.isLoading || series.isError || series.data.length > 0;

export const trendHasData = (
  key: HealthTrendKey,
  data: HealthTrendsData
): boolean => {
  const { steps, weight, sleep, hydration, calories } = data;
  const heartRate = data.heartRate ?? NO_HEART_RATE;
  const vo2max = data.vo2max ?? NO_VO2MAX;
  const mood = data.mood ?? NO_MOOD;
  const bloodPressure = data.bloodPressure ?? NO_BLOOD_PRESSURE;
  const expenditure = data.expenditure ?? NO_EXPENDITURE;
  switch (key) {
    case 'steps':
      return shouldShowTrend(steps);
    case 'weight':
      return shouldShowTrend(weight);
    // Sleep cannot use `shouldShowTrend`: its `data` is padded to one entry per day in the
    // window, so it is never empty and the page would show for users with no sleep at all.
    case 'sleep':
      return sleep.isLoading || sleep.isError || sleep.nightsWithData > 0;
    // Hydration cannot use `shouldShowTrend` either: `useHydrationRange` zero-fills every
    // day in the window, so `data` is never empty and the page would show for users who
    // have never logged water. A day of zero is real data; a window of them is not.
    case 'hydration':
      return (
        hydration.isLoading ||
        hydration.isError ||
        hydration.data.some((point) => point.milliliters > 0)
      );
    // Same reasoning as hydration: `useCaloriesRange` zero-fills every day too.
    case 'calories':
      return (
        calories.isLoading ||
        calories.isError ||
        calories.data.some((point) => point.calories > 0)
      );
    // Wearable-synced metrics wait for readings so users without them see no empty error card
    case 'heartRate':
      return heartRate.isLoading || heartRate.data.length > 0;
    case 'vo2max':
      return vo2max.data.length > 0;
    case 'mood':
      return shouldShowTrend(mood);
    // Waits for readings, like VO2 max, so a person who never logs one sees no empty card.
    case 'bloodPressure':
      return bloodPressure.data.length > 0;
    // Waits until the estimate has something learned from the person's own logs: a range
    // of formula baselines is not worth a page, and the empty state lives in the report.
    case 'expenditure':
      return (
        expenditure.isLoading ||
        (!expenditure.isError &&
          expenditure.data.length > 0 &&
          !hasNoMeasuredExpenditure(expenditure.data))
      );
  }
};

type HealthTrendChartProps = HealthTrendsData & { trendKey: HealthTrendKey };

const HealthTrendChart: React.FC<HealthTrendChartProps> = ({
  trendKey,
  steps,
  weight,
  sleep,
  hydration,
  calories,
  heartRate = NO_HEART_RATE,
  vo2max = NO_VO2MAX,
  mood = NO_MOOD,
  bloodPressure = NO_BLOOD_PRESSURE,
  expenditure = NO_EXPENDITURE,
  range,
  ranges,
  weightUnit,
  waterUnit,
  weightGoal,
  weightTrendOptions,
  hydrationGoals,
  calorieGoals,
}) => {
  const { t } = useTranslation();
  const trendRange = rangeForTrend({ range, ranges }, trendKey);
  switch (trendKey) {
    case 'steps':
      return <StepsBarChart {...steps} range={trendRange} />;
    case 'weight':
      return (
        <WeightLineChart
          {...weight}
          range={trendRange}
          unit={weightUnit}
          goal={weightGoal}
          trendOptions={weightTrendOptions}
        />
      );
    case 'sleep':
      return <SleepTimelineChart {...sleep} range={trendRange} />;
    case 'hydration':
      return (
        <HydrationBarChart
          {...hydration}
          range={trendRange}
          unit={waterUnit}
          goals={hydrationGoals}
        />
      );
    case 'calories':
      return (
        <CaloriesBarChart
          {...calories}
          range={trendRange}
          goals={calorieGoals}
        />
      );
    case 'heartRate':
      return <HeartRateLineChart {...heartRate} range={trendRange} />;
    case 'vo2max':
      return <Vo2MaxLineChart {...vo2max} range={trendRange} />;
    case 'mood':
      return (
        <MoodLineChart
          {...mood}
          range={trendRange}
          title={t('charts.mood.title', { defaultValue: 'Mood' })}
        />
      );
    case 'bloodPressure':
      return <BloodPressureLineChart {...bloodPressure} range={trendRange} />;
    case 'expenditure':
      return (
        <ExpenditureLineChart
          data={expenditure.data}
          isLoading={expenditure.isLoading}
          isError={expenditure.isError}
          xLabels={trendRange === '7d' ? '7d' : '30d90d'}
          compact
        />
      );
  }
};

export default HealthTrendChart;
