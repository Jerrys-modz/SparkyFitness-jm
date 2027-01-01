import type { MealPlannerEntry } from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';
import { useEnergyUnit } from '../../../../hooks/useEnergyUnit';
import { useMealPlanner } from '../../../../hooks/useMealPlanner';
import {
  energyUnitLabel,
  formatEnergyNumber,
} from '../../../../utils/energyUnit';
import Icon from '../../../Icon';
import {
  AdditionCard,
  Caption,
  CardStatus,
  Headline,
  type ViewStatus,
} from '../AdditionCard';
import { moreLines } from '../additionLabels';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

type Line = Pick<
  MealPlannerEntry,
  'id' | 'kind' | 'name' | 'note' | 'logged'
> & {
  nutrition: { calories: number } | null;
};

export default function PlannedMealsCard({
  date,
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const { entries, isLoading, isError, isPlaceholderData } = useMealPlanner(
    date,
    date
  );
  const energyUnit = useEnergyUnit();
  return (
    <PlannedMealsView
      {...{ size, settings, isConnected, onPress, energyUnit }}
      // The day before stays in the query while the next one loads.
      lines={entries.filter((entry) => entry.plan_date === date)}
      loading={isLoading || isPlaceholderData}
      error={isError}
    />
  );
}

export function Sample({ size, settings }: DashboardSampleProps<Settings>) {
  const { t } = useTranslation();
  const lines = [
    {
      name: t('dashboardAdditions.sampleBreakfast', {
        defaultValue: 'Overnight oats',
      }),
      calories: 420,
      logged: true,
    },
    {
      name: t('dashboardAdditions.sampleLunch', {
        defaultValue: 'Chicken and rice bowl',
      }),
      calories: 610,
      logged: false,
    },
    {
      name: t('dashboardAdditions.sampleDinner', {
        defaultValue: 'Salmon with potatoes',
      }),
      calories: 680,
      logged: false,
    },
  ].map(({ name, calories, logged }, index) => ({
    id: String(index),
    kind: 'meal' as const,
    name,
    note: null,
    logged,
    nutrition: { calories },
  }));
  return (
    <PlannedMealsView
      {...{ size, settings, lines }}
      isConnected
      energyUnit="kcal"
    />
  );
}

function PlannedMealsView({
  size,
  settings,
  isConnected,
  lines,
  energyUnit,
  loading,
  error,
  onPress,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & {
    lines: readonly Line[];
    energyUnit: ReturnType<typeof useEnergyUnit>;
  }) {
  const { t } = useTranslation();
  const accent = useCSSVariable('--color-accent-primary') as string;
  const unitText = energyUnitLabel(energyUnit, t);
  const total = lines.reduce(
    (sum, line) => sum + (line.nutrition?.calories ?? 0),
    0
  );
  const rows = size.rowSpan === 1 ? 0 : size.rowSpan === 2 ? 4 : 8;
  const foods = lines.filter(({ kind }) => kind !== 'note');
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="calories"
      size={size}
      onPress={onPress}
    >
      {!lines.length ? (
        <CardStatus
          label={t('dashboardAdditions.nothingPlanned', {
            defaultValue: 'Nothing planned',
          })}
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : (
        <>
          <Headline compact suffix={unitText}>
            {formatEnergyNumber(total, energyUnit)}
          </Headline>
          {rows === 0 && (
            <Caption>
              {t('dashboardAdditions.loggedOfPlanned', {
                defaultValue: '{{logged}} of {{planned}} logged',
                logged: foods.filter(({ logged }) => logged).length,
                planned: foods.length,
              })}
            </Caption>
          )}
          {lines.slice(0, rows).map((line) => (
            <View key={line.id} className="flex-row items-center gap-2">
              <Text
                numberOfLines={1}
                className={`flex-1 text-sm ${line.logged ? 'text-text-secondary' : 'text-text-primary'} ${line.kind === 'note' ? 'italic' : ''}`}
              >
                {line.kind === 'note'
                  ? line.note
                  : (line.name ??
                    t('mealPlanner.unavailable', {
                      defaultValue: 'No longer available',
                    }))}
              </Text>
              {line.nutrition && size.columnSpan > 2 ? (
                <Caption>
                  {`${formatEnergyNumber(line.nutrition.calories, energyUnit)} ${unitText}`}
                </Caption>
              ) : null}
              {line.logged ? (
                <Icon
                  name="checkmark-circle"
                  size={16}
                  color={accent}
                  accessibilityLabel={t('mealPlanner.isLogged', {
                    defaultValue: 'Logged',
                  })}
                />
              ) : null}
            </View>
          ))}
          {rows > 0 && lines.length > rows ? (
            <Caption>{moreLines(t, lines.length - rows)}</Caption>
          ) : null}
        </>
      )}
    </AdditionCard>
  );
}
