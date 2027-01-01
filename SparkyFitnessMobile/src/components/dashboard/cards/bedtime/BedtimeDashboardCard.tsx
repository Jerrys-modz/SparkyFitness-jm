import type { BedtimeGuidanceData } from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { useBedtime } from '../../../../hooks/useBedtime';
import { usePreferences } from '../../../../hooks/usePreferences';
import type { UserPreferences } from '../../../../types/preferences';
import { formatTimeLabel } from '../../../../utils/entryTimeDisplay';
import { formatSleepDuration } from '../../../../utils/sleepDay';
import {
  AdditionCard,
  Caption,
  CardStatus,
  Headline,
  Panel,
  number,
  type ViewStatus,
} from '../AdditionCard';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

export default function BedtimeDashboardCard({
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const { preferences } = usePreferences({ enabled: isConnected });
  const { data, isLoading, isError } = useBedtime();
  return (
    <BedtimeView
      {...{ size, settings, isConnected, onPress }}
      guidance={data ?? null}
      timeFormat={preferences?.time_format}
      loading={isLoading}
      error={isError && !data}
    />
  );
}

export function Sample({ size, settings }: DashboardSampleProps<Settings>) {
  return (
    <BedtimeView
      {...{ size, settings }}
      isConnected
      guidance={{
        suggestedBedtime: '22:40',
        wakeTime: '06:45',
        sleepNeedHours: 7.75,
        nightsUsed: 14,
        nightsNeeded: 7,
      }}
    />
  );
}

function BedtimeView({
  size,
  settings,
  isConnected,
  guidance,
  timeFormat,
  loading,
  error,
  onPress,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & {
    guidance: Pick<
      BedtimeGuidanceData,
      | 'suggestedBedtime'
      | 'wakeTime'
      | 'sleepNeedHours'
      | 'nightsUsed'
      | 'nightsNeeded'
    > | null;
    timeFormat?: UserPreferences['time_format'];
  }) {
  const { t } = useTranslation();
  const clock = (value: string) => formatTimeLabel(value, timeFormat) ?? value;
  const wake = guidance?.wakeTime ? clock(guidance.wakeTime) : null;
  const need =
    guidance?.sleepNeedHours != null
      ? formatSleepDuration(Math.round(guidance.sleepNeedHours * 3600), t)
      : null;
  const facts = [
    wake && {
      label: t('dashboardAdditions.wakeTime', { defaultValue: 'Wake time' }),
      value: wake,
    },
    need && {
      label: t('dashboardAdditions.sleepGoalTonight', {
        defaultValue: 'Sleep need',
      }),
      value: need,
    },
  ].filter((fact) => !!fact);
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="cat-violet"
      size={size}
      onPress={onPress}
    >
      {!guidance?.suggestedBedtime ? (
        <CardStatus
          label={
            guidance
              ? t('dashboardAdditions.bedtimeLearning', {
                  defaultValue: '{{used}} of {{needed}} nights recorded',
                  used: number(guidance.nightsUsed),
                  needed: number(guidance.nightsNeeded),
                })
              : t('dashboardAdditions.unavailable', {
                  defaultValue: 'Data unavailable',
                })
          }
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : (
        <>
          <Headline compact={size.rowSpan === 1}>
            {clock(guidance.suggestedBedtime)}
          </Headline>
          {size.rowSpan === 1 ? (
            wake && (
              <Caption>
                {t('dashboardAdditions.wakeAt', {
                  defaultValue: 'Wake at {{time}}',
                  time: wake,
                })}
              </Caption>
            )
          ) : (
            <Panel>
              <View className="flex-row flex-wrap gap-3">
                {facts.map(({ label, value }) => (
                  <View key={label} className="max-w-full">
                    <Caption>{label}</Caption>
                    <Text className="text-text-primary font-semibold">
                      {value}
                    </Text>
                  </View>
                ))}
              </View>
            </Panel>
          )}
        </>
      )}
    </AdditionCard>
  );
}
