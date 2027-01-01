import { PAIN_MAX, isInjuryOpen, type Injury } from '@workspace/shared';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { useInjuries } from '../../../../hooks/useInjuries';
import { useRefetchOnFocus } from '../../../../hooks/useRefetchOnFocus';
import { formatDayLabel } from '../../../../utils/dayLabel';
import { injuryName } from '../../../../utils/injuryLabels';
import {
  AdditionCard,
  Caption,
  CardAction,
  CardStatus,
  number,
  type ViewStatus,
} from '../AdditionCard';
import { moreLines } from '../additionLabels';
import type {
  DashboardCardProps,
  DashboardNavigation,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

type OpenInjury = Pick<Injury, 'id' | 'area' | 'side'> & {
  latest_checkin: { pain: number; entry_date: string } | null;
};

export default function InjuryCheckinCard({
  date,
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const navigation = useNavigation<DashboardNavigation>();
  const { data, isLoading, isError, refetch } = useInjuries({
    enabled: isConnected,
  });
  useRefetchOnFocus(refetch, isConnected);
  return (
    <InjuriesView
      {...{ size, settings, isConnected, onPress }}
      // Only from the day the injury started, as after a workout.
      injuries={(data ?? []).filter(
        (injury) => isInjuryOpen(injury) && injury.started_on <= date
      )}
      loading={isLoading}
      error={isError && !data}
      onLog={(id) => navigation.navigate('InjuryDetail', { id })}
    />
  );
}

export function Sample({
  size,
  settings,
  date,
}: DashboardSampleProps<Settings>) {
  return (
    <InjuriesView
      {...{ size, settings }}
      isConnected
      injuries={[
        {
          id: 'sample',
          area: 'calf',
          side: 'left',
          latest_checkin: { pain: 3, entry_date: date },
        },
      ]}
    />
  );
}

function InjuriesView({
  size,
  settings,
  isConnected,
  injuries,
  loading,
  error,
  onPress,
  onLog,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & {
    injuries: readonly OpenInjury[];
    onLog?: (id: string) => void;
  }) {
  const { t } = useTranslation();
  const rows = size.rowSpan === 1 ? 1 : size.rowSpan === 2 ? 2 : 4;
  const logLabel = t('dashboardAdditions.logPain', {
    defaultValue: 'Log pain',
  });
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="cat-pink"
      size={size}
      onPress={onPress}
    >
      {!injuries.length ? (
        <CardStatus
          label={t('dashboardAdditions.noInjuries', {
            defaultValue: 'No open injuries',
          })}
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : (
        <>
          {injuries.slice(0, rows).map((injury) => (
            <View
              key={injury.id}
              className="flex-row flex-wrap items-center justify-between"
            >
              <View className="shrink">
                <Text className="text-sm font-semibold text-text-primary">
                  {injuryName(t, injury)}
                </Text>
                <Caption>
                  {injury.latest_checkin
                    ? t('dashboardAdditions.lastPain', {
                        defaultValue: 'Pain {{pain}}/{{max}} · {{date}}',
                        pain: number(injury.latest_checkin.pain),
                        max: number(PAIN_MAX),
                        date: formatDayLabel(injury.latest_checkin.entry_date),
                      })
                    : t('dashboardAdditions.noPain', {
                        defaultValue: 'Pain not rated yet',
                      })}
                </Caption>
              </View>
              <CardAction
                label={logLabel}
                onPress={onLog && (() => onLog(injury.id))}
              />
            </View>
          ))}
          {injuries.length > rows ? (
            <Caption>{moreLines(t, injuries.length - rows)}</Caption>
          ) : null}
        </>
      )}
    </AdditionCard>
  );
}
