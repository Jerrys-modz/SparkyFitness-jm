import {
  addDays,
  type PlannedSeason,
  type RunProgramResponse,
} from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import { useCSSVariable } from 'uniwind';
import { useAccountToday } from '../../../../hooks/useAccountToday';
import { useSeasonPlan } from '../../../../hooks/useSeasonPlan';
import { useRunProgram } from '../../../../services/runProgramService';
import { formatDateWithYear } from '../../../../utils/dayLabel';
import {
  seasonBlockName,
  seasonStatusOf,
  seasonStatusText,
} from '../../../../utils/seasonPlanText';
import { seasonBlockWeek } from '../../../../utils/seasonBlockWeek';
import {
  AdditionCard,
  Caption,
  CardStatus,
  Track,
  type ViewStatus,
} from '../AdditionCard';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

export default function SeasonPlanCard({
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const { plan, isError } = useSeasonPlan();
  const { program } = useRunProgram();
  const today = useAccountToday();
  return (
    <SeasonView
      {...{ size, settings, isConnected, onPress, today }}
      season={plan?.season ?? null}
      program={program ?? null}
      loading={!plan && !isError}
      error={!plan && isError}
    />
  );
}

export function Sample({
  size,
  settings,
  date,
}: DashboardSampleProps<Settings>) {
  const block = {
    run_days: [],
    lifting_days: [],
    started_program_id: null,
  };
  return (
    <SeasonView
      {...{ size, settings }}
      isConnected
      today={date}
      program={null}
      season={{
        race_date: addDays(date, 75),
        race_distance: 'half',
        level: 'some',
        blocks: [
          {
            ...block,
            id: 'current',
            kind: 'race',
            program_id: null,
            start_date: addDays(date, -23),
            end_date: addDays(date, 75),
            status: 'started',
          },
        ],
      }}
    />
  );
}

function SeasonView({
  size,
  settings,
  isConnected,
  season,
  program,
  today,
  loading,
  error,
  onPress,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & {
    season: PlannedSeason | null;
    program: RunProgramResponse | null;
    today: string;
  }) {
  const { t } = useTranslation();
  const color = useCSSVariable('--color-sport-running') as string;
  const status = season ? seasonStatusOf(season, program, today) : null;
  const current = status && !status.over ? status.current : null;
  const week = current ? seasonBlockWeek(current, today) : null;
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="sport-running"
      size={size}
      onPress={onPress}
    >
      {!season || !status ? (
        <CardStatus
          label={t('runPrograms.season.plan', {
            defaultValue: 'Plan a season',
          })}
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : (
        <>
          {current && week ? (
            <>
              <Text
                numberOfLines={size.rowSpan === 1 ? 1 : 2}
                className="text-base font-bold text-text-primary"
              >
                {seasonBlockName(t, season, current.program_id)}
              </Text>
              <Caption>
                {t('dashboardAdditions.weekOf', {
                  defaultValue: 'Week {{week}} of {{total}}',
                  week: week.week,
                  total: week.total,
                })}
              </Caption>
              <Track fraction={week.week / week.total} color={color} />
            </>
          ) : null}
          {!current || size.rowSpan > 1 ? (
            <Caption>{seasonStatusText(t, season, status)}</Caption>
          ) : null}
          {size.rowSpan > 1 && !status.over ? (
            <Caption>
              {t('dashboardAdditions.raceDay', {
                defaultValue: 'Race day: {{date}}',
                date: formatDateWithYear(season.race_date),
              })}
            </Caption>
          ) : null}
        </>
      )}
    </AdditionCard>
  );
}
