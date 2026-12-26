import {
  bodyBatteryLevel,
  sourceDisplayName,
  STRESS_BANDS,
  stressBand,
  type BodyBatteryLevel,
  type BodyBatteryStressDay,
  type BodyBatteryStressPoint,
  type StressBand,
} from '@workspace/shared';
import { Rect } from '@shopify/react-native-skia';
import type { TFunction } from 'i18next';
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { useCSSVariable } from 'uniwind';
import { CartesianChart } from 'victory-native';

import { useBodyBatteryStress } from '../hooks/useBodyBatteryStress';
import { usePreferences } from '../hooks/usePreferences';
import { formatLocalizedNumber } from '../localization';
import { useAppPreferencesStore } from '../stores/appPreferencesStore';
import { useDiaryDateStore } from '../stores/diaryDateStore';
import { formatDateToTimeLabel } from '../utils/entryTimeDisplay';
import { formatSleepDuration } from '../utils/sleepDay';
import { CHART_LABEL_FONT_SIZE, useChartFont } from './charts/chartFormatting';
import LineSeriesMark from './charts/LineSeriesMark';
import ProgressRing from './ProgressRing';

const RING_SIZE = 84;
const RING_STROKE = 9;
const CHART_HEIGHT = 140;
const Y_TICKS = [0, 50, 100];

const levelLabel = (t: TFunction, level: BodyBatteryLevel): string => {
  switch (level) {
    case 'low':
      return t('bodyBatteryStress.level.low', { defaultValue: 'Low' });
    case 'moderate':
      return t('bodyBatteryStress.level.moderate', {
        defaultValue: 'Moderate',
      });
    case 'good':
      return t('bodyBatteryStress.level.good', { defaultValue: 'Good' });
    case 'excellent':
      return t('bodyBatteryStress.level.excellent', {
        defaultValue: 'Excellent',
      });
  }
};

const bandLabel = (t: TFunction, band: StressBand): string => {
  switch (band) {
    case 'rest':
      return t('bodyBatteryStress.band.rest', { defaultValue: 'Rest' });
    case 'low':
      return t('bodyBatteryStress.band.low', { defaultValue: 'Low' });
    case 'medium':
      return t('bodyBatteryStress.band.medium', { defaultValue: 'Medium' });
    case 'high':
      return t('bodyBatteryStress.band.high', { defaultValue: 'High' });
  }
};

interface ChartProps {
  points: BodyBatteryStressPoint[];
  batteryColor: string;
  bandColors: Record<StressBand, string>;
  formatClock: (ms: number) => string;
}

/** Stress as bars in their band's color, with the Body Battery line on top. */
const LevelsChart: React.FC<ChartProps> = ({
  points,
  batteryColor,
  bandColors,
  formatClock,
}) => {
  const font = useChartFont(CHART_LABEL_FONT_SIZE);
  const textMuted = useCSSVariable('--color-text-muted') as string;
  const data = useMemo(
    () =>
      points.map((point) => ({
        t: point.startMs,
        bodyBattery: point.bodyBattery,
        stress: point.stress,
      })),
    [points]
  );

  return (
    <View style={{ height: CHART_HEIGHT }} testID="body-battery-stress-chart">
      <CartesianChart
        data={data}
        xKey="t"
        yKeys={['bodyBattery', 'stress']}
        domain={{ y: [0, 100] }}
        domainPadding={{ left: 4, right: 4, top: 4 }}
        xAxis={{
          font,
          tickCount: 4,
          labelColor: textMuted,
          formatXLabel: formatClock,
        }}
        yAxis={[
          {
            font,
            // Must match tickValues.length, or victory-native re-samples them.
            tickCount: Y_TICKS.length,
            tickValues: Y_TICKS,
            labelColor: textMuted,
            formatYLabel: (value: number | null) =>
              value === null ? '' : formatLocalizedNumber(value),
          },
        ]}
      >
        {({ points: plotted, chartBounds }) => {
          const width =
            (chartBounds.right - chartBounds.left) / plotted.stress.length;
          return (
            <>
              {plotted.stress.map((bar) =>
                typeof bar.y === 'number' && typeof bar.yValue === 'number' ? (
                  <Rect
                    key={bar.xValue}
                    x={bar.x - width / 2}
                    y={bar.y}
                    width={Math.max(1, width - 0.5)}
                    height={Math.max(0, chartBounds.bottom - bar.y)}
                    color={bandColors[stressBand(bar.yValue)]}
                  />
                ) : null
              )}
              <LineSeriesMark
                points={plotted.bodyBattery}
                color={batteryColor}
                strokeWidth={2.5}
                curveType="linear"
                connectMissingData
              />
            </>
          );
        }}
      </CartesianChart>
    </View>
  );
};

interface GaugeProps {
  title: string;
  value: number;
  color: string;
  word: string;
  details: (string | null)[];
}

const Gauge: React.FC<GaugeProps> = ({
  title,
  value,
  color,
  word,
  details,
}) => {
  const track = useCSSVariable('--color-progress-track') as string;
  return (
    <View className="items-center flex-1">
      <View
        accessible
        accessibilityLabel={`${title}: ${formatLocalizedNumber(value)}, ${word}`}
        style={{ width: RING_SIZE, height: RING_SIZE }}
        className="items-center justify-center"
      >
        <ProgressRing
          progress={value / 100}
          size={RING_SIZE}
          strokeWidth={RING_STROKE}
          color={color}
          backgroundColor={track}
        />
        <View className="absolute">
          <Text className="text-text-primary text-2xl font-bold">
            {formatLocalizedNumber(value)}
          </Text>
        </View>
      </View>
      <Text className="text-text-primary text-sm font-medium mt-1">
        {title}
      </Text>
      <Text className="text-text-primary text-xs text-center">{word}</Text>
      {details.map((detail) =>
        detail ? (
          <Text
            key={detail}
            className="text-text-secondary text-xs text-center"
          >
            {detail}
          </Text>
        ) : null
      )}
    </View>
  );
};

interface BodyBatteryStressViewProps {
  day: BodyBatteryStressDay;
  formatClock: (ms: number) => string;
}

/** Draws a day; split from the card so it can be tested without the query. */
export const BodyBatteryStressView: React.FC<BodyBatteryStressViewProps> = ({
  day,
  formatClock,
}) => {
  const { t } = useTranslation();
  const [batteryColor, rest, low, medium, high] = useCSSVariable([
    '--color-cat-green',
    '--color-cat-blue',
    '--color-cat-amber',
    '--color-cat-orange',
    '--color-icon-danger',
  ]) as [string, string, string, string, string];
  const bandColors = { rest, low, medium, high };
  // The chart's line stays green; the ring is colored by how full it is.
  const levelColors: Record<BodyBatteryLevel, string> = {
    low: high,
    moderate: medium,
    good: rest,
    excellent: batteryColor,
  };
  const { bodyBattery, stress, points } = day;
  const sources = [
    ...new Set(
      [bodyBattery?.source, stress?.source]
        .filter((source) => source !== undefined)
        .map(sourceDisplayName)
    ),
  ];
  // Without readings through the day there is no latest level, only the peak.
  const batteryValue = bodyBattery?.latest?.value ?? bodyBattery?.highest;

  return (
    <View
      testID="body-battery-stress-card"
      className="bg-surface rounded-xl p-4 mb-3 shadow-sm"
    >
      <View className="flex-row items-center justify-between mb-3">
        <Text className="font-bold text-text-secondary">
          {t('bodyBatteryStress.title', {
            defaultValue: 'Body Battery & Stress',
          })}
        </Text>
        <Text className="text-text-muted text-xs">{sources.join(' · ')}</Text>
      </View>

      <View className="flex-row justify-between">
        {bodyBattery && batteryValue != null ? (
          <Gauge
            title={t('bodyBatteryStress.bodyBattery', {
              defaultValue: 'Body Battery',
            })}
            value={batteryValue}
            color={levelColors[bodyBatteryLevel(batteryValue)]}
            word={levelLabel(t, bodyBatteryLevel(batteryValue))}
            details={[
              bodyBattery.latest
                ? t('bodyBatteryStress.asOf', {
                    defaultValue: 'At {{time}}',
                    time: formatClock(bodyBattery.latest.atMs),
                  })
                : t('bodyBatteryStress.dayPeak', {
                    defaultValue: "The day's peak",
                  }),
              bodyBattery.charged !== null && bodyBattery.drained !== null
                ? t('bodyBatteryStress.chargedDrained', {
                    defaultValue: '+{{charged}} / -{{drained}}',
                    charged: formatLocalizedNumber(bodyBattery.charged),
                    drained: formatLocalizedNumber(bodyBattery.drained),
                  })
                : null,
            ]}
          />
        ) : null}
        {stress ? (
          <Gauge
            title={t('bodyBatteryStress.stress', { defaultValue: 'Stress' })}
            value={stress.average}
            color={bandColors[stressBand(stress.average)]}
            word={bandLabel(t, stressBand(stress.average))}
            details={[
              t('bodyBatteryStress.dayAverage', {
                defaultValue: 'Average for the day',
              }),
              stress.highest !== null
                ? t('bodyBatteryStress.max', {
                    defaultValue: 'Max {{value}}',
                    value: formatLocalizedNumber(stress.highest),
                  })
                : null,
            ]}
          />
        ) : null}
      </View>

      {points.length > 0 ? (
        <View className="mt-3">
          <LevelsChart
            points={points}
            batteryColor={batteryColor}
            bandColors={bandColors}
            formatClock={formatClock}
          />
          <View className="flex-row flex-wrap justify-center gap-x-3 gap-y-1 mt-2">
            {bodyBattery?.latest ? (
              <View className="flex-row items-center gap-1.5">
                <View
                  style={{
                    width: 14,
                    height: 3,
                    backgroundColor: batteryColor,
                  }}
                />
                <Text className="text-text-secondary text-xs">
                  {t('bodyBatteryStress.bodyBattery', {
                    defaultValue: 'Body Battery',
                  })}
                </Text>
              </View>
            ) : null}
            {stress?.bandSeconds
              ? STRESS_BANDS.map((band) => (
                  <View key={band} className="flex-row items-center gap-1.5">
                    <View
                      className="rounded-sm"
                      style={{
                        width: 10,
                        height: 10,
                        backgroundColor: bandColors[band],
                      }}
                    />
                    <Text className="text-text-secondary text-xs">
                      {bandLabel(t, band)}{' '}
                      {formatSleepDuration(stress.bandSeconds?.[band], t)}
                    </Text>
                  </View>
                ))
              : null}
          </View>
        </View>
      ) : null}
    </View>
  );
};

/**
 * The Dashboard's Body Battery and stress for the day it shows, as a watch
 * reported them. Nothing is drawn for a day without either, so an account
 * without such a watch never sees the card.
 */
const BodyBatteryStressCard: React.FC = () => {
  const visible = useAppPreferencesStore((s) => s.bodyBatteryStressCardVisible);
  const date = useDiaryDateStore((s) => s.selectedDate);
  const { preferences } = usePreferences();
  const { day, timeZone } = useBodyBatteryStress(date, visible);
  if (!day) return null;
  return (
    <BodyBatteryStressView
      day={day}
      formatClock={(ms) =>
        formatDateToTimeLabel(
          new Date(ms),
          preferences?.time_format,
          undefined,
          timeZone
        )
      }
    />
  );
};

export default BodyBatteryStressCard;
