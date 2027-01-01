import type { FitnessFatigueResponse } from '@workspace/shared';
import { addDays } from '@workspace/shared';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useCSSVariable } from 'uniwind';
import { Text, View } from 'react-native';
import { useFitnessFatigue } from '../../../../hooks/useFitnessFatigue';
import {
  AdditionCard,
  Caption,
  CardStatus,
  Headline,
  Trend,
  number,
  type ViewStatus,
} from '../AdditionCard';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

type Curve = FitnessFatigueResponse['fitnessFatigue'];

const statusLabel = (t: TFunction, status: Curve['status']): string => {
  switch (status) {
    case 'fresh':
      return t('dashboardAdditions.formFresh', { defaultValue: 'Fresh' });
    case 'tired':
      return t('dashboardAdditions.formTired', { defaultValue: 'Tired' });
    case 'neutral':
      return t('dashboardAdditions.formBalanced', { defaultValue: 'Balanced' });
    default:
      return t('exerciseStatistics.fitness.form.learning', {
        defaultValue: 'Still learning your normal. Keep logging.',
      });
  }
};

export default function FitnessFatigueCard({
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const { data, isLoading, isError } = useFitnessFatigue(isConnected);
  return (
    <FitnessView
      {...{ size, settings, isConnected, onPress }}
      curve={data?.fitnessFatigue}
      loading={isLoading}
      error={isError && !data}
    />
  );
}

export function Sample({
  size,
  settings,
  date,
}: DashboardSampleProps<Settings>) {
  const points = Array.from({ length: 90 }, (_, index) => {
    const fitness = 28 + index / 8;
    const fatigue = 32 + index / 12 + 7 * Math.sin(index / 5);
    return {
      day: addDays(date, index - 89),
      load: 0,
      fitness,
      fatigue,
      form: fitness - fatigue,
    };
  });
  return (
    <FitnessView
      {...{ size, settings }}
      isConnected
      curve={{ points, today: points[89]!, status: 'neutral' }}
    />
  );
}

function FitnessView({
  size,
  settings,
  isConnected,
  curve,
  loading,
  error,
  onPress,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & { curve: Curve | undefined }) {
  const { t } = useTranslation();
  const [fitnessColor, fatigueColor] = useCSSVariable([
    '--color-cat-blue',
    '--color-cat-orange',
  ]) as string[];
  const today = curve?.status === 'noData' ? null : curve?.today;
  const points = curve?.points.slice(-Number(settings.days)) ?? [];
  const fitness = t('exerciseStatistics.fitness.fitness', {
    defaultValue: 'Fitness',
  });
  const fatigue = t('exerciseStatistics.fitness.fatigue', {
    defaultValue: 'Fatigue',
  });
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="cat-blue"
      size={size}
      onPress={onPress}
    >
      {!curve || !today ? (
        <CardStatus
          label={t('dashboardAdditions.noTraining', {
            defaultValue: 'No training logged yet',
          })}
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : (
        <>
          {curve.status === 'learning' ? (
            <Caption>{statusLabel(t, curve.status)}</Caption>
          ) : (
            <Headline
              compact
              suffix={`${t('exerciseStatistics.fitness.formLabel', { defaultValue: 'Form' })} ${number(today.form)}`}
            >
              {statusLabel(t, curve.status)}
            </Headline>
          )}
          <View className="flex-row flex-wrap gap-x-3">
            <Text
              className="text-xs font-semibold"
              style={{ color: fitnessColor }}
            >
              {`${fitness} ${number(today.fitness)}`}
            </Text>
            <Text
              className="text-xs font-semibold"
              style={{ color: fatigueColor }}
            >
              {`${fatigue} ${number(today.fatigue)}`}
            </Text>
          </View>
          {size.rowSpan > 1 && points.length > 1 ? (
            <Trend
              height={size.rowSpan > 2 ? 150 : 70}
              label={t('dashboardAdditions.fitnessTrend', {
                defaultValue: 'Fitness and fatigue over {{days}} days',
                days: number(points.length),
              })}
              series={[
                {
                  values: points.map((point) => point.fitness),
                  color: fitnessColor!,
                },
                {
                  values: points.map((point) => point.fatigue),
                  color: fatigueColor!,
                },
              ]}
            />
          ) : null}
        </>
      )}
    </AdditionCard>
  );
}
