import { useMemo } from 'react';
import {
  addDays,
  averageBloodPressure,
  classifyBloodPressure,
} from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import { useCSSVariable } from 'uniwind';
import { useBloodPressureRange } from '../../../../hooks/useBloodPressure';
import { useRefetchOnFocus } from '../../../../hooks/useRefetchOnFocus';
import {
  bloodPressureCategoryLabel,
  bloodPressureCategoryTextClass,
} from '../../../../utils/bloodPressureCopy';
import { formatDayLabel } from '../../../../utils/dayLabel';
import {
  AdditionCard,
  Caption,
  CardStatus,
  Headline,
  Trend,
  number,
  type ViewStatus,
} from '../AdditionCard';
import { additionLabels } from '../additionLabels';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

type Reading = { date: string; systolic: number; diastolic: number };

export default function BloodPressureCard({
  date,
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const { readings, data, isLoading, isError, refetch } = useBloodPressureRange(
    addDays(date, 1 - Number(settings.days)),
    date
  );
  useRefetchOnFocus(refetch, isConnected);
  return (
    <BloodPressureView
      {...{ size, settings, isConnected, onPress, readings }}
      loading={isLoading}
      error={isError && !data}
    />
  );
}

export function Sample({
  date,
  size,
  settings,
}: DashboardSampleProps<Settings>) {
  const readings = [
    [126, 82],
    [122, 80],
    [124, 79],
    [119, 78],
    [121, 77],
    [117, 76],
  ].map(([systolic, diastolic], index) => ({
    date: addDays(date, index - 5),
    systolic: systolic!,
    diastolic: diastolic!,
  }));
  return <BloodPressureView {...{ size, settings, readings }} isConnected />;
}

function BloodPressureView({
  size,
  settings,
  isConnected,
  readings,
  loading,
  error,
  onPress,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & { readings: readonly Reading[] }) {
  const { t } = useTranslation();
  const [systolicColor, diastolicColor] = useCSSVariable([
    '--color-cat-pink',
    '--color-cat-blue',
  ]) as [string, string];
  const latest = readings[readings.length - 1];
  const average = useMemo(
    () => averageBloodPressure([...readings]),
    [readings]
  );
  const shown = settings.headline === 'average' ? average : latest;
  // An average of days is not a reading, so only a reading gets a category.
  const category =
    latest && settings.headline === 'latest'
      ? classifyBloodPressure(latest)
      : null;
  const caption =
    settings.headline === 'average'
      ? t('dashboardAdditions.averageOfDays', {
          count: Number(settings.days),
          defaultValue: 'Average, last {{count}} days',
          defaultValue_one: 'Average, last {{count}} day',
          defaultValue_other: 'Average, last {{count}} days',
        })
      : latest
        ? formatDayLabel(latest.date, 'short')
        : '';
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="cat-pink"
      size={size}
      onPress={onPress}
    >
      {!shown ? (
        <CardStatus
          label={t('bloodPressure.chartEmpty', {
            defaultValue: 'No readings yet',
          })}
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : (
        <>
          <Headline
            compact={size.rowSpan === 1}
            suffix={t('dashboardAdditions.mmHg', { defaultValue: 'mmHg' })}
          >
            {`${number(shown.systolic)}/${number(shown.diastolic)}`}
          </Headline>
          <Caption>
            {caption}
            {category ? ' · ' : ''}
            {category ? (
              <Text className={bloodPressureCategoryTextClass(category)}>
                {bloodPressureCategoryLabel(t, category)}
              </Text>
            ) : null}
          </Caption>
          {size.rowSpan > 1 && readings.length > 1 ? (
            <Trend
              height={size.rowSpan > 2 ? 110 : 52}
              label={t('dashboardAdditions.bloodPressureTrend', {
                defaultValue: 'Systolic and diastolic over {{days}} days',
                days: number(Number(settings.days)),
              })}
              series={[
                {
                  values: readings.map(({ systolic }) => systolic),
                  color: systolicColor,
                },
                {
                  values: readings.map(({ diastolic }) => diastolic),
                  color: diastolicColor,
                },
              ]}
            />
          ) : null}
          {size.rowSpan > 2 && average && settings.headline === 'latest' ? (
            <Caption>
              {`${additionLabels.average(t)} ${number(average.systolic)}/${number(average.diastolic)}`}
            </Caption>
          ) : null}
        </>
      )}
    </AdditionCard>
  );
}
