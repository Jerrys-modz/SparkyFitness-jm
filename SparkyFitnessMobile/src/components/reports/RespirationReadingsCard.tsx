import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { respirationReadingsQueryKey } from '../../hooks/queryKeys';
import { formatLocalizedNumber } from '../../localization';
import { fetchRespirationReadings } from '../../services/api/healthSamplesApi';
import { formatTooltipDate } from '../charts/chartFormatting';
import KineticsCurveChart from '../charts/KineticsCurveChart';

const formatRate = (value: number) =>
  formatLocalizedNumber(value, { maximumFractionDigits: 1 });

/**
 * Breathing rate through the newest day with readings, near the end of the
 * report's range. Shows nothing when no device sent any.
 */
const RespirationReadingsCard: React.FC<{ endDate: string }> = ({
  endDate,
}) => {
  const { t } = useTranslation();
  const { data } = useQuery({
    queryKey: respirationReadingsQueryKey(endDate),
    queryFn: () => fetchRespirationReadings(endDate),
  });
  const average = useMemo(
    () =>
      data
        ? data.points.reduce((sum, point) => sum + point.value, 0) /
          data.points.length
        : 0,
    [data]
  );
  if (!data) return null;

  return (
    <View className="bg-surface rounded-xl p-4 my-2 shadow-sm">
      <Text className="text-text-primary text-lg font-semibold">
        {t('respirationReadings.title', { defaultValue: 'Breathing rate' })}
      </Text>
      <Text className="text-text-secondary text-sm mb-2">
        {t('respirationReadings.summary', {
          defaultValue: '{{date}} · average {{value}} breaths/min',
          date: formatTooltipDate(data.day),
          value: formatRate(average),
        })}
      </Text>
      <KineticsCurveChart
        data={data.points}
        testID="respiration-readings-chart"
        formatYLabel={formatRate}
      />
    </View>
  );
};

export default RespirationReadingsCard;
