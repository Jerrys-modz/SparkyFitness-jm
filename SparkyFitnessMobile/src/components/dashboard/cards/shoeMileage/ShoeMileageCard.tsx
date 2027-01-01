import type { ShoeResponse } from '@workspace/shared';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';
import { usePreferences } from '../../../../hooks/usePreferences';
import { useShoes } from '../../../../hooks/useShoes';
import { raceUnitLabel } from '../../../../utils/raceText';
import { distanceFromKm } from '../../../../utils/unitConversions';
import {
  AdditionCard,
  Caption,
  CardStatus,
  Track,
  number,
  type ViewStatus,
} from '../AdditionCard';
import { moreLines } from '../additionLabels';
import type {
  DashboardCardProps,
  DashboardSampleProps,
} from '../defineDashboardCard';
import { title, type Settings } from './index';

type Shoe = Pick<
  ShoeResponse,
  | 'id'
  | 'name'
  | 'nickname'
  | 'total_distance_km'
  | 'retirement_distance_km'
  | 'is_worn_out'
>;

/** From this share of its limit a pair is marked as close to it. */
const NEAR_LIMIT = 0.9;
const worn = (shoe: Shoe) =>
  shoe.total_distance_km / shoe.retirement_distance_km;

export default function ShoeMileageCard({
  size,
  settings,
  isConnected,
  onPress,
}: DashboardCardProps<Settings>) {
  const { shoes, isLoading, isError } = useShoes('active');
  const { preferences } = usePreferences();
  return (
    <ShoesView
      {...{ size, settings, isConnected, onPress, shoes }}
      unit={preferences?.default_distance_unit === 'miles' ? 'miles' : 'km'}
      loading={isLoading}
      error={isError}
    />
  );
}

export function Sample({ size, settings }: DashboardSampleProps<Settings>) {
  const { t } = useTranslation();
  const shoe = { nickname: null, retirement_distance_km: 800 };
  return (
    <ShoesView
      {...{ size, settings }}
      isConnected
      unit="km"
      shoes={[
        {
          ...shoe,
          id: 'daily',
          name: t('dashboardAdditions.sampleDailyShoes', {
            defaultValue: 'Daily pair',
          }),
          total_distance_km: 742,
          is_worn_out: false,
        },
        {
          ...shoe,
          id: 'race',
          name: t('dashboardAdditions.sampleRaceShoes', {
            defaultValue: 'Race pair',
          }),
          total_distance_km: 180,
          is_worn_out: false,
        },
      ]}
    />
  );
}

function ShoesView({
  size,
  settings,
  isConnected,
  shoes,
  unit,
  loading,
  error,
  onPress,
}: Omit<DashboardSampleProps<Settings>, 'date'> &
  ViewStatus & { shoes: readonly Shoe[]; unit: 'km' | 'miles' }) {
  const { t } = useTranslation();
  const [running, warning] = useCSSVariable([
    '--color-sport-running',
    '--color-icon-warning',
  ]) as string[];
  const sorted = [...shoes].sort((a, b) => worn(b) - worn(a));
  const rows = size.rowSpan === 1 ? 1 : size.rowSpan === 2 ? 2 : 4;
  const show = (km: number) => number(distanceFromKm(km, unit));
  return (
    <AdditionCard
      title={title(t)}
      showTitle={settings.showTitle}
      tone="sport-running"
      size={size}
      onPress={onPress}
    >
      {!sorted.length ? (
        <CardStatus
          label={t('dashboardAdditions.noShoes', {
            defaultValue: 'No shoes added',
          })}
          loading={loading}
          error={error}
          connected={isConnected}
        />
      ) : (
        <>
          {sorted.slice(0, rows).map((shoe) => (
            <View key={shoe.id} accessible className="gap-1">
              <Text
                numberOfLines={1}
                className="text-sm font-semibold text-text-primary"
              >
                {shoe.nickname || shoe.name}
              </Text>
              <Track
                fraction={worn(shoe)}
                color={worn(shoe) >= NEAR_LIMIT ? warning : running}
              />
              <Caption>
                {`${show(shoe.total_distance_km)} / ${show(shoe.retirement_distance_km)} ${raceUnitLabel(t, unit)}`}
                {shoe.is_worn_out
                  ? ` · ${t('shoes.wornOut', { defaultValue: 'Worn out' })}`
                  : worn(shoe) >= NEAR_LIMIT
                    ? ` · ${t('dashboardAdditions.nearLimit', {
                        defaultValue: 'Near its limit',
                      })}`
                    : ''}
              </Caption>
            </View>
          ))}
          {size.rowSpan > 1 && sorted.length > rows ? (
            <Caption>{moreLines(t, sorted.length - rows)}</Caption>
          ) : null}
        </>
      )}
    </AdditionCard>
  );
}
