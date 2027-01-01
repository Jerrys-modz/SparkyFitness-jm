import { useNavigation } from '@react-navigation/native';
import {
  addDays,
  daysBetween,
  formatRaceTime,
  splitRaceLog,
  type Race,
} from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { usePreferences } from '../../../../hooks/usePreferences';
import { useRaces } from '../../../../hooks/useRaces';
import { formatDayLabel } from '../../../../utils/dayLabel';
import { raceDistanceText, raceName } from '../../../../utils/raceText';
import {
  AdditionCard,
  Caption,
  CardAction,
  CardStatus,
  Headline,
  type ViewStatus,
} from '../AdditionCard';
import type {
  DashboardCardProps,
  DashboardNavigation,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

export default function RaceCountdownCard({
  size,
  settings,
  isConnected,
}: DashboardCardProps<Settings>) {
  const navigation = useNavigation<DashboardNavigation>();
  const { preferences } = usePreferences({ enabled: isConnected });
  const { data, isLoading, isError } = useRaces();
  const coming = data ? splitRaceLog(data.races, data.today).coming : [];
  const race = coming.find((item) => item.is_countdown) ?? coming[0] ?? null;
  return (
    <RaceCountdownView
      {...{ size, settings, isConnected, race }}
      today={data?.today ?? ''}
      unit={preferences?.default_distance_unit === 'miles' ? 'miles' : 'km'}
      loading={isLoading}
      error={isError && !data}
      onPress={() =>
        race
          ? navigation.navigate('RaceDetail', { raceId: race.id })
          : navigation.navigate('Races')
      }
      onAdd={() => navigation.navigate('RaceDetail', {})}
    />
  );
}

export function Sample({
  date,
  size,
  settings,
}: DashboardSampleProps<Settings>) {
  const { t } = useTranslation();
  return (
    <RaceCountdownView
      {...{ size, settings }}
      isConnected
      today={date}
      unit="km"
      race={{
        name: t('dashboardAdditions.sampleRace', {
          defaultValue: 'City half marathon',
        }),
        race_date: addDays(date, 24),
        distance_km: 21.0975,
        goal_seconds: 6300,
      }}
    />
  );
}

function RaceCountdownView({
  size,
  settings,
  isConnected,
  race,
  today,
  unit,
  loading,
  error,
  onPress,
  onAdd,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & {
    race: Pick<
      Race,
      'name' | 'race_date' | 'distance_km' | 'goal_seconds'
    > | null;
    today: string;
    unit: 'km' | 'miles';
    onAdd?: () => void;
  }) {
  const { t } = useTranslation();
  const left = race ? daysBetween(today, race.race_date) : 0;
  const facts = race
    ? [
        formatDayLabel(race.race_date, 'short'),
        race.distance_km ? raceDistanceText(t, race.distance_km, unit) : null,
        race.goal_seconds
          ? t('races.goalShort', {
              defaultValue: 'goal {{time}}',
              time: formatRaceTime(race.goal_seconds),
            })
          : null,
      ].filter(Boolean)
    : [];
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="sport-running"
      size={size}
      onPress={onPress}
    >
      {!race ? (
        <CardStatus
          label={t('dashboardAdditions.noRace', {
            defaultValue: 'No race coming up',
          })}
          loading={loading}
          error={error}
          connected={isConnected}
        >
          <CardAction
            label={t('races.add', { defaultValue: 'Add race' })}
            onPress={onAdd}
          />
        </CardStatus>
      ) : (
        <>
          <Headline compact={size.rowSpan === 1}>
            {left === 0
              ? t('races.today', { defaultValue: 'Today' })
              : t('runPrograms.goals.raceIn', {
                  count: left,
                  defaultValue: '{{count}} days to go',
                  defaultValue_one: '{{count}} day to go',
                  defaultValue_other: '{{count}} days to go',
                })}
          </Headline>
          <Caption>{raceName(t, race)}</Caption>
          {size.rowSpan > 1 || size.columnSpan > 2 ? (
            <Caption>{facts.join(' · ')}</Caption>
          ) : null}
        </>
      )}
    </AdditionCard>
  );
}
