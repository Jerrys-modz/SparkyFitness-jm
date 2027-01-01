import type { GetRunGoalsResponse } from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { useCSSVariable } from 'uniwind';
import { useRunGoals } from '../../../../hooks/useRunGoals';
import { raceUnitLabel } from '../../../../utils/raceText';
import { distanceFromKm } from '../../../../utils/unitConversions';
import {
  AdditionCard,
  Caption,
  CardStatus,
  Headline,
  Track,
  number,
  type ViewStatus,
} from '../AdditionCard';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

export default function RunningGoalCard({
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const { data, loaded, isError, distanceUnit } = useRunGoals();
  return (
    <RunningGoalView
      {...{ size, settings, isConnected, onPress }}
      target={data?.goals?.weekly_distance_km ?? null}
      progress={data?.progress ?? null}
      unit={distanceUnit}
      loading={!loaded && !isError}
      error={isError && !data}
    />
  );
}

export function Sample({ size, settings }: DashboardSampleProps<Settings>) {
  return (
    <RunningGoalView
      {...{ size, settings }}
      isConnected
      target={30}
      unit="km"
      progress={{
        week_distance_km: 18.4,
        weekly_percent: 61,
        daily_needed_km: 3.9,
        days_left_in_week: 3,
      }}
    />
  );
}

function RunningGoalView({
  size,
  settings,
  isConnected,
  target,
  progress,
  unit,
  loading,
  error,
  onPress,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & {
    target: number | null;
    progress: Pick<
      GetRunGoalsResponse['progress'],
      | 'week_distance_km'
      | 'weekly_percent'
      | 'daily_needed_km'
      | 'days_left_in_week'
    > | null;
    unit: 'km' | 'miles';
  }) {
  const { t } = useTranslation();
  const color = useCSSVariable('--color-sport-running') as string;
  const unitText = raceUnitLabel(t, unit);
  const shown = (km: number) => number(distanceFromKm(km, unit), 1);
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="sport-running"
      size={size}
      onPress={onPress}
    >
      {!progress ? (
        <CardStatus
          label={t('dashboardAdditions.noGoal', {
            defaultValue: 'No goal set',
          })}
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : (
        <>
          <Headline
            compact={size.rowSpan === 1}
            color={color}
            suffix={
              target === null
                ? unitText
                : t('runPrograms.goals.ofTarget', {
                    target: shown(target),
                    unit: unitText,
                    defaultValue: '/ {{target}} {{unit}}',
                  })
            }
          >
            {shown(progress.week_distance_km)}
          </Headline>
          {target !== null && (
            <Track
              fraction={(progress.weekly_percent ?? 0) / 100}
              color={color}
            />
          )}
          {target === null ? (
            <Caption>
              {t('dashboardAdditions.noGoal', { defaultValue: 'No goal set' })}
            </Caption>
          ) : progress.daily_needed_km === null ? (
            <Caption>
              {t('runPrograms.goals.weeklyReached', {
                defaultValue: 'Weekly goal reached',
              })}
            </Caption>
          ) : size.rowSpan > 1 || size.columnSpan > 2 ? (
            <Caption>
              {t('runPrograms.goals.weeklyNeeded', {
                amount: shown(progress.daily_needed_km),
                unit: unitText,
                count: progress.days_left_in_week,
                defaultValue:
                  'About {{amount}} {{unit}} a day to reach it ({{count}} days left)',
                defaultValue_one:
                  '{{amount}} {{unit}} today to reach it ({{count}} day left)',
                defaultValue_other:
                  'About {{amount}} {{unit}} a day to reach it ({{count}} days left)',
              })}
            </Caption>
          ) : null}
        </>
      )}
    </AdditionCard>
  );
}
