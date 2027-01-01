import type { WeeklyCalorieBudgetDay } from '@workspace/shared';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useCSSVariable } from 'uniwind';
import { useDailySummary } from '../../../../hooks/useDailySummary';
import { useEnergyUnit } from '../../../../hooks/useEnergyUnit';
import {
  energyUnitLabel,
  formatEnergyNumber,
} from '../../../../utils/energyUnit';
import { weeklyBudgetUsed } from '../../../../utils/weeklyBudgetUsed';
import {
  AdditionCard,
  Caption,
  CardStatus,
  Headline,
  Track,
  type ViewStatus,
} from '../AdditionCard';
import { openCardDiary } from '../cardDiary';
import type {
  DashboardCardProps,
  DashboardNavigation,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

type Budget = Pick<
  WeeklyCalorieBudgetDay,
  'weekBudget' | 'eatenSoFar' | 'openEaten' | 'target' | 'shift' | 'daysLeft'
>;

/** Everything comes from the server's `weeklyCalorieBudget`, as in the Diary. */
export default function WeeklyBudgetCard({
  date,
  size,
  settings,
  isConnected,
}: DashboardCardProps<Settings>) {
  const navigation = useNavigation<DashboardNavigation>();
  const { summary, isLoading, isError } = useDailySummary({ date });
  const budget = summary?.weeklyCalorieBudget;
  return (
    <BudgetView
      {...{ size, settings, isConnected, budget }}
      eatenToday={summary?.calorieBalance.eaten ?? 0}
      unit={useEnergyUnit()}
      loading={isLoading}
      error={isError && !summary}
      onPress={() =>
        summary && !budget
          ? navigation.navigate('CalorieSettings')
          : openCardDiary(navigation, date, 'meals')
      }
    />
  );
}

export function Sample({ size, settings }: DashboardSampleProps<Settings>) {
  return (
    <BudgetView
      {...{ size, settings }}
      isConnected
      unit={useEnergyUnit()}
      eatenToday={1240}
      budget={{
        weekBudget: 15400,
        eatenSoFar: 6900,
        target: 2120,
        shift: -80,
        daysLeft: 4,
      }}
    />
  );
}

function BudgetView({
  size,
  settings,
  isConnected,
  budget,
  eatenToday,
  unit,
  loading,
  error,
  onPress,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & {
    budget: Budget | undefined;
    eatenToday: number;
    unit: ReturnType<typeof useEnergyUnit>;
  }) {
  const { t } = useTranslation();
  const color = useCSSVariable('--color-calories') as string;
  const show = (kcal: number) => formatEnergyNumber(kcal, unit);
  const used = budget ? weeklyBudgetUsed(budget, eatenToday) : 0;
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="calories"
      size={size}
      onPress={onPress}
    >
      {!budget ? (
        <CardStatus
          label={t('dashboardAdditions.noWeeklyBudget', {
            defaultValue: 'No weekly budget for this day',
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
            suffix={t('dashboardAdditions.leftThisWeek', {
              defaultValue: '{{unit}} left this week',
              unit: energyUnitLabel(unit, t),
            })}
          >
            {show(budget.weekBudget - used)}
          </Headline>
          <Track
            fraction={budget.weekBudget > 0 ? used / budget.weekBudget : 0}
            color={color}
          />
          {size.rowSpan > 1 ? (
            <>
              <Caption>
                {t('weeklyBudget.used', {
                  defaultValue: 'Used of {{total}}',
                  total: show(budget.weekBudget),
                })}
                {`: ${show(used)}`}
              </Caption>
              <Caption>
                {t('weeklyBudget.dayTarget', {
                  defaultValue: 'Target for this day',
                })}
                {`: ${show(budget.target)}`}
                {budget.shift
                  ? ` (${budget.shift < 0 ? '−' : '+'}${show(Math.abs(budget.shift))})`
                  : ''}
              </Caption>
              <Caption>
                {t('weeklyBudget.daysLeft', {
                  count: budget.daysLeft,
                  defaultValue: '{{count}} days left',
                  defaultValue_one: '{{count}} day left',
                  defaultValue_other: '{{count}} days left',
                })}
              </Caption>
            </>
          ) : null}
        </>
      )}
    </AdditionCard>
  );
}
