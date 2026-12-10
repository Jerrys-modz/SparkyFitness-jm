import {
  DEVICE_SLEEP_SCORE_PARTS,
  addDays,
  convertTemperatureDelta,
  type DeviceSleepScorePart,
  type DeviceSleepScorePartKey,
  type RecordZone,
  type SleepDeviceDetails,
  type SleepNightResponse,
  type TemperatureUnit,
} from '@workspace/shared';
import type { TFunction } from 'i18next';
import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { useFitnessFatigue } from '../hooks/useFitnessFatigue';
import { usePreferences } from '../hooks/usePreferences';
import { useSleepNight } from '../hooks/useSleepNight';
import { formatLocalizedNumber } from '../localization';
import { formatClockTime, formatSleepDuration } from '../utils/sleepDay';
import { wordDeviceCode } from '../utils/sleepNight';
import SleepNightSeriesChart from './SleepNightSeriesChart';

const PERCENT_PARTS: readonly DeviceSleepScorePartKey[] = [
  'deepPercentage',
  'lightPercentage',
  'remPercentage',
];

const partLabel = (part: DeviceSleepScorePartKey, t: TFunction): string => {
  switch (part) {
    case 'overall':
      return t('sleep.night.partOverall', { defaultValue: 'Overall' });
    case 'totalDuration':
      return t('sleep.night.partDuration', { defaultValue: 'Duration' });
    case 'stress':
      return t('sleep.night.partStress', { defaultValue: 'Stress' });
    case 'awakeCount':
      return t('sleep.night.partAwakeCount', { defaultValue: 'Times awake' });
    case 'restlessness':
      return t('sleep.night.partRestlessness', {
        defaultValue: 'Restlessness',
      });
    case 'deepPercentage':
      return t('sleep.night.partDeep', { defaultValue: 'Deep sleep' });
    case 'lightPercentage':
      return t('sleep.night.partLight', { defaultValue: 'Light sleep' });
    case 'remPercentage':
      return t('sleep.night.partRem', { defaultValue: 'REM sleep' });
  }
};

/** A device's rating, worded; an unknown one as the device sent it. */
const ratingLabel = (qualifier: string | undefined, t: TFunction) => {
  switch (qualifier?.toUpperCase()) {
    case 'EXCELLENT':
      return t('sleep.night.ratingExcellent', { defaultValue: 'Excellent' });
    case 'GOOD':
      return t('sleep.night.ratingGood', { defaultValue: 'Good' });
    case 'FAIR':
      return t('sleep.night.ratingFair', { defaultValue: 'Fair' });
    case 'POOR':
      return t('sleep.night.ratingPoor', { defaultValue: 'Poor' });
    default:
      return wordDeviceCode(qualifier);
  }
};

const partValue = (
  key: DeviceSleepScorePartKey,
  part: DeviceSleepScorePart,
  t: TFunction
): string | null => {
  if (part.value == null) return null;
  if (!PERCENT_PARTS.includes(key)) {
    return formatLocalizedNumber(part.value, { maximumFractionDigits: 0 });
  }
  const value = formatLocalizedNumber(part.value, { maximumFractionDigits: 0 });
  if (part.optimal_start == null || part.optimal_end == null) {
    return `${value}%`;
  }
  return t('sleep.night.percentWithRange', {
    defaultValue: '{{value}}% (usual {{low}}–{{high}}%)',
    value,
    low: formatLocalizedNumber(part.optimal_start, {
      maximumFractionDigits: 0,
    }),
    high: formatLocalizedNumber(part.optimal_end, {
      maximumFractionDigits: 0,
    }),
  });
};

const Row: React.FC<{ label: string; value: string; testID?: string }> = ({
  label,
  value,
  testID,
}) => (
  <View testID={testID} className="flex-row justify-between py-1.5">
    <Text className="text-sm text-text-secondary flex-1 pr-2">{label}</Text>
    <Text className="text-sm text-text-primary text-right">{value}</Text>
  </View>
);

const numberOf = (value: number | string | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const codeOf = (value: number | string | undefined): string | undefined =>
  typeof value === 'string' ? value : undefined;

interface DetailsProps {
  details: SleepDeviceDetails;
  showSkinTemperature: boolean;
  temperatureUnit: TemperatureUnit;
  trainingLoad: number | null | undefined;
}

/** The device's score breakdown, sleep need and other overnight details. */
export const SleepNightDetailsCard: React.FC<DetailsProps> = ({
  details,
  showSkinTemperature,
  temperatureUnit,
  trainingLoad,
}) => {
  const { t } = useTranslation();
  const rows: React.ReactNode[] = [];

  const feedback = wordDeviceCode(details.score_feedback);
  const insight = wordDeviceCode(
    details.score_personalized_insight ?? details.score_insight
  );

  for (const key of DEVICE_SLEEP_SCORE_PARTS) {
    if (key === 'overall') continue;
    const part = details.score_breakdown?.[key];
    if (!part) continue;
    const value = [partValue(key, part, t), ratingLabel(part.qualifier, t)]
      .filter(Boolean)
      .join(' · ');
    if (!value) continue;
    rows.push(
      <Row
        key={`part-${key}`}
        testID={`sleep-night-part-${key}`}
        label={partLabel(key, t)}
        value={value}
      />
    );
  }

  const need = details.sleep_need ?? {};
  const needActual = numberOf(need.actual);
  const needBaseline = numberOf(need.baseline);
  const needRows: React.ReactNode[] = [];
  if (needActual != null) {
    needRows.push(
      <Row
        key="need"
        testID="sleep-night-need"
        label={t('sleep.night.sleepNeed', { defaultValue: 'Sleep need' })}
        value={
          needBaseline != null && needBaseline !== needActual
            ? t('sleep.night.sleepNeedWithBaseline', {
                defaultValue: '{{need}} (usual {{baseline}})',
                need: formatSleepDuration(needActual * 60, t),
                baseline: formatSleepDuration(needBaseline * 60, t),
              })
            : formatSleepDuration(needActual * 60, t)
        }
      />
    );
    const adjustments: [string, string | undefined][] = [
      [
        t('sleep.night.needTraining', { defaultValue: 'From training' }),
        codeOf(need.trainingFeedback),
      ],
      [
        t('sleep.night.needHistory', { defaultValue: 'From recent sleep' }),
        codeOf(need.sleepHistoryAdjustment),
      ],
      [
        t('sleep.night.needHrv', { defaultValue: 'From HRV' }),
        codeOf(need.hrvAdjustment),
      ],
      [
        t('sleep.night.needNaps', { defaultValue: 'From naps' }),
        codeOf(need.napAdjustment),
      ],
    ];
    for (const [label, code] of adjustments) {
      const worded = wordDeviceCode(code);
      if (worded) {
        needRows.push(
          <Row key={`need-${label}`} label={label} value={worded} />
        );
      }
    }
  }

  const otherRows: React.ReactNode[] = [];
  if (details.nap_seconds != null && details.nap_seconds > 0) {
    otherRows.push(
      <Row
        key="naps"
        testID="sleep-night-naps"
        label={t('sleep.night.naps', { defaultValue: 'Naps that day' })}
        value={formatSleepDuration(details.nap_seconds, t)}
      />
    );
  }
  const breathing = wordDeviceCode(details.breathing_disruption_severity);
  if (breathing) {
    otherRows.push(
      <Row
        key="breathing"
        testID="sleep-night-breathing"
        label={t('sleep.night.breathingDisruptions', {
          defaultValue: 'Breathing variations',
        })}
        value={breathing}
      />
    );
  }
  if (showSkinTemperature && details.skin_temp_deviation_c != null) {
    const delta = convertTemperatureDelta(
      details.skin_temp_deviation_c,
      temperatureUnit
    );
    const unit =
      temperatureUnit === 'fahrenheit'
        ? t('sleep.fahrenheitUnit', { defaultValue: '°F' })
        : t('sleep.celsiusUnit', { defaultValue: '°C' });
    otherRows.push(
      <Row
        key="skin"
        testID="sleep-night-skin-temp"
        label={t('sleep.skinTemperatureDeviation', {
          defaultValue: 'Skin temp. vs usual',
        })}
        value={`${delta > 0 ? '+' : ''}${formatLocalizedNumber(delta, {
          maximumFractionDigits: 1,
        })} ${unit}`}
      />
    );
  }
  if (trainingLoad != null) {
    otherRows.push(
      <Row
        key="load"
        testID="sleep-night-training-load"
        label={t('sleep.night.trainingLoadBefore', {
          defaultValue: 'Training load the day before',
        })}
        value={
          trainingLoad > 0
            ? formatLocalizedNumber(trainingLoad, { maximumFractionDigits: 0 })
            : t('sleep.night.noTraining', { defaultValue: 'Rest day' })
        }
      />
    );
  }

  if (
    !feedback &&
    !insight &&
    rows.length === 0 &&
    needRows.length === 0 &&
    otherRows.length === 0
  ) {
    return null;
  }

  return (
    <View
      testID="sleep-night-details"
      className="bg-surface rounded-xl p-4 mb-3 shadow-sm"
    >
      <Text className="text-base font-semibold text-text-primary mb-1">
        {t('sleep.night.scoreBreakdown', { defaultValue: 'Score breakdown' })}
      </Text>
      {feedback ? (
        <Text
          testID="sleep-night-feedback"
          className="text-sm text-text-primary mb-1"
        >
          {feedback}
        </Text>
      ) : null}
      {insight && insight !== feedback ? (
        <Text className="text-sm text-text-secondary mb-1">{insight}</Text>
      ) : null}
      {rows}
      {needRows.length > 0 ? (
        <View className="mt-2 pt-2 border-t border-border-subtle">
          {needRows}
        </View>
      ) : null}
      {otherRows.length > 0 ? (
        <View className="mt-2 pt-2 border-t border-border-subtle">
          {otherRows}
        </View>
      ) : null}
    </View>
  );
};

interface ChartsProps {
  night: SleepNightResponse;
  zone: RecordZone | null;
}

/** Every overnight series, sharing one held instant. */
export const SleepNightCharts: React.FC<ChartsProps> = ({ night, zone }) => {
  const { t } = useTranslation();
  const { preferences } = usePreferences();
  const [selectedMs, setSelectedMs] = useState<number | null>(null);
  const bedtimeMs = Date.parse(night.bedtime);
  const wakeMs = Date.parse(night.wake_time);
  const formatClock = useCallback(
    (ms: number) =>
      formatClockTime(
        new Date(ms).toISOString(),
        preferences?.time_format,
        zone
      ),
    [preferences?.time_format, zone]
  );
  if (!(wakeMs > bedtimeMs)) return null;

  const { series } = night;
  const charts: {
    key: keyof SleepNightResponse['series'];
    title: string;
    unit?: string;
    tone?: 'accent' | 'danger';
    format?: Intl.NumberFormatOptions;
  }[] = [
    {
      key: 'heart_rate',
      title: t('sleep.night.heartRate', { defaultValue: 'Heart rate' }),
      unit: t('sleep.bpmUnit', { defaultValue: 'bpm' }),
      tone: 'danger',
    },
    {
      key: 'hrv',
      title: t('sleep.overnightHrv', { defaultValue: 'Overnight HRV' }),
      unit: t('sleep.msUnit', { defaultValue: 'ms' }),
    },
    {
      key: 'stress',
      title: t('sleep.night.stress', { defaultValue: 'Stress' }),
    },
    {
      key: 'body_battery',
      title: t('sleep.night.bodyBattery', { defaultValue: 'Body Battery' }),
    },
    {
      key: 'respiration',
      title: t('sleep.night.breathingRate', { defaultValue: 'Breathing rate' }),
      unit: t('sleep.night.breathsUnit', { defaultValue: 'brpm' }),
      format: { maximumFractionDigits: 1 },
    },
    {
      key: 'spo2',
      title: t('sleep.night.spo2', { defaultValue: 'SpO2' }),
      unit: t('sleep.percentUnit', { defaultValue: '%' }),
    },
    {
      key: 'movement',
      title: t('sleep.night.movement', { defaultValue: 'Movement' }),
      format: { maximumFractionDigits: 1 },
    },
  ];
  const shown = charts.filter((c) =>
    series[c.key].some((p) => typeof p.v === 'number')
  );
  if (shown.length === 0) return null;

  return (
    <View
      testID="sleep-night-charts"
      className="bg-surface rounded-xl p-4 mb-3 shadow-sm"
    >
      <Text className="text-base font-semibold text-text-primary">
        {t('sleep.night.overnight', { defaultValue: 'Overnight' })}
      </Text>
      <Text className="text-xs text-text-muted mb-2">
        {t('sleep.night.holdHint', {
          defaultValue:
            'Press and hold a chart to read every chart at that time',
        })}
      </Text>
      {shown.map((chart) => (
        <SleepNightSeriesChart
          key={chart.key}
          testID={`sleep-night-chart-${chart.key}`}
          title={chart.title}
          points={series[chart.key]}
          bedtimeMs={bedtimeMs}
          wakeMs={wakeMs}
          unit={chart.unit}
          format={chart.format}
          tone={chart.tone}
          selectedMs={selectedMs}
          onSelectMs={setSelectedMs}
          formatClock={formatClock}
        />
      ))}
    </View>
  );
};

interface SectionProps {
  entryId: string;
  entryDate: string;
  zone: RecordZone | null;
  isMainSleep: boolean;
  /** False when the biometrics card already shows a skin temperature. */
  showSkinTemperature: boolean;
  temperatureUnit: TemperatureUnit;
}

/**
 * What the device reported about the night beyond its totals: score
 * breakdown, sleep need, naps, breathing and the overnight charts. Shows
 * nothing for a night without them, and nothing on a failed load: it adds
 * to the screen, it is not its content.
 */
const SleepNightSection: React.FC<SectionProps> = ({
  entryId,
  entryDate,
  zone,
  isMainSleep,
  showSkinTemperature,
  temperatureUnit,
}) => {
  const { night } = useSleepNight(entryId);
  const { data: fitness } = useFitnessFatigue(isMainSleep);
  if (!night) return null;

  // The night is filed on the day it ended; its training is the day before.
  const dayBefore = addDays(entryDate, -1);
  const trainingLoad = isMainSleep
    ? fitness?.fitnessFatigue.points.find((p) => p.day === dayBefore)?.load
    : undefined;

  return (
    <>
      {night.details ? (
        <SleepNightDetailsCard
          details={night.details}
          showSkinTemperature={showSkinTemperature}
          temperatureUnit={temperatureUnit}
          trainingLoad={trainingLoad}
        />
      ) : null}
      <SleepNightCharts night={night} zone={zone} />
    </>
  );
};

export default SleepNightSection;
