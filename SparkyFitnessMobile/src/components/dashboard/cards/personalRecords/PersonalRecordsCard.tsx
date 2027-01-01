import { shareFormat, type ExercisePRMatrixResponse } from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { useShareUnits } from '../../../share/useShareWords';
import { usePersonalRecords } from '../../../../hooks/usePersonalRecords';
import { useRefetchOnFocus } from '../../../../hooks/useRefetchOnFocus';
import { formatDateWithYear } from '../../../../utils/dayLabel';
import {
  distanceStandardLabel,
  sportGroupLabel,
} from '../../../../utils/personalRecords';
import {
  AdditionCard,
  Caption,
  CardStatus,
  type ViewStatus,
} from '../AdditionCard';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

type Cardio = Pick<
  ExercisePRMatrixResponse['cardioPRs'][number],
  | 'id'
  | 'sportGroup'
  | 'distanceStandard'
  | 'label'
  | 'formattedTime'
  | 'achievedAt'
>;
type Strength = ExercisePRMatrixResponse['strength1RMs'][number];

export default function PersonalRecordsCard({
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const { records, strength, isLoading, isError, refetch } =
    usePersonalRecords(isConnected);
  useRefetchOnFocus(refetch, isConnected);
  return (
    <RecordsView
      {...{ size, settings, isConnected, onPress, strength }}
      cardio={records}
      loading={isLoading}
      error={isError}
    />
  );
}

export function Sample({
  size,
  settings,
  date,
}: DashboardSampleProps<Settings>) {
  const { t } = useTranslation();
  return (
    <RecordsView
      {...{ size, settings }}
      isConnected
      strength={[
        {
          exerciseName: t('dashboardAdditions.sampleSquat', {
            defaultValue: 'Squat',
          }),
          estimatedOneRMKg: 117,
          weightKg: 100,
          reps: 5,
          achievedAt: date,
        },
      ]}
      cardio={[
        {
          id: '5k',
          sportGroup: 'run',
          distanceStandard: '5k',
          label: '',
          formattedTime: '24:36',
          achievedAt: date,
        },
      ]}
    />
  );
}

function RecordsView({
  size,
  settings,
  isConnected,
  cardio,
  strength,
  loading,
  error,
  onPress,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & { cardio: readonly Cardio[]; strength: readonly Strength[] }) {
  const { t } = useTranslation();
  const format = shareFormat(useShareUnits());
  const rows = [
    ...(settings.sport === 'cardio'
      ? []
      : strength.map((record) => ({
          key: `strength-${record.exerciseName}`,
          name: record.exerciseName,
          value: `${format.weight(record.weightKg)} × ${record.reps}`,
          achievedAt: record.achievedAt,
        }))),
    ...(settings.sport === 'strength'
      ? []
      : cardio.map((record) => ({
          key: `cardio-${record.sportGroup}-${record.distanceStandard}-${record.id}`,
          name: `${sportGroupLabel(t, record.sportGroup ?? 'other')} · ${distanceStandardLabel(t, record)}`,
          value: record.formattedTime,
          achievedAt: record.achievedAt,
        }))),
  ].sort((a, b) => b.achievedAt.localeCompare(a.achievedAt));
  const shown = size.rowSpan === 1 ? 1 : size.rowSpan === 2 ? 3 : 5;
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="cat-orange"
      size={size}
      onPress={onPress}
    >
      {!rows.length ? (
        <CardStatus
          label={t('dashboardAdditions.noRecords', {
            defaultValue: 'No records yet',
          })}
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : (
        rows.slice(0, shown).map((row) => (
          <View key={row.key} accessible>
            <View className="flex-row items-center gap-2">
              <Text
                numberOfLines={1}
                className="flex-1 text-sm text-text-primary"
              >
                {row.name}
              </Text>
              <Text className="text-sm font-bold text-text-primary">
                {row.value}
              </Text>
            </View>
            <Caption>{formatDateWithYear(row.achievedAt.slice(0, 10))}</Caption>
          </View>
        ))
      )}
    </AdditionCard>
  );
}
