import React from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import {
  isWidgetMetric,
  widgetMetricAccents,
  type CustomReportResponse,
} from '@workspace/shared';
import Svg, { Circle, Path } from 'react-native-svg';

import { useWidgetAccentColors } from '../../hooks/useWidgetAccentColors';
import { customReportSeriesColor } from '../../constants/customReportPalette';
import { withAlpha } from '../../utils/colors';
import {
  WIDGET_PREVIEW_SAMPLES,
  WIDGET_CHART_LEGEND_ROWS,
  WIDGET_PREVIEW_SIZES,
  WIDGET_PREVIEW_CUSTOM_SAMPLE,
  type WidgetPreviewSample,
} from '../../constants/widgetBuilder';
import {
  PREVIEW_TITLE_HEIGHT,
  previewLayout,
} from '../../utils/widgetPreviewLayout';
import {
  sampleWidgetPoints,
  widgetChartPaths,
  type SampleChartSeries,
} from '../../utils/widgetChartPath';
import {
  draftShowsReport,
  widgetMetricLabels,
  widgetMetricName,
  type WidgetDraft,
} from '../../utils/widgetBuilder';

interface PreviewItem {
  key: string;
  label: string;
  sample: WidgetPreviewSample;
  /** Its own color, else the widget's. */
  color: string | undefined;
}

const figure = (sample: WidgetPreviewSample): string =>
  sample.unit ? `${sample.number} ${sample.unit}` : sample.number;

function Ring({
  progress,
  size,
  color,
}: {
  progress: number;
  size: number;
  color: string | undefined;
}) {
  const stroke = size * 0.11;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  return (
    <Svg width={size} height={size}>
      <Circle
        cx={center}
        cy={center}
        r={radius}
        stroke={color}
        strokeOpacity={0.2}
        strokeWidth={stroke}
        fill="none"
      />
      <Circle
        cx={center}
        cy={center}
        r={radius}
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${circumference * Math.max(0, Math.min(1, progress))} ${circumference}`}
        rotation={-90}
        origin={`${center}, ${center}`}
        fill="none"
      />
    </Svg>
  );
}

/** Concentric rings, outermost first, one per number. */
function ConcentricRings({
  rings,
  size,
}: {
  rings: { progress: number; color: string | undefined }[];
  size: number;
}) {
  const stroke = Math.min(12, size / (rings.length * 2 + 3));
  const gap = stroke * 0.35;
  const center = size / 2;
  return (
    <Svg width={size} height={size}>
      {rings.map((ring, i) => {
        const radius = (size - stroke) / 2 - i * (stroke + gap);
        const circumference = 2 * Math.PI * radius;
        const progress = Math.max(0, Math.min(1, ring.progress));
        return (
          <React.Fragment key={i}>
            <Circle
              cx={center}
              cy={center}
              r={radius}
              stroke={ring.color}
              strokeOpacity={0.2}
              strokeWidth={stroke}
              fill="none"
            />
            <Circle
              cx={center}
              cy={center}
              r={radius}
              stroke={ring.color}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${circumference * progress} ${circumference}`}
              rotation={-90}
              origin={`${center}, ${center}`}
              fill="none"
            />
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

function Bar({
  progress,
  color,
  height = 6,
}: {
  progress: number;
  color: string | undefined;
  height?: number;
}) {
  return (
    <View
      className="rounded-full overflow-hidden"
      style={{
        height,
        backgroundColor: color ? withAlpha(color, 0.2) : undefined,
      }}
    >
      <View
        className="rounded-full"
        style={{
          height,
          backgroundColor: color,
          width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`,
        }}
      />
    </View>
  );
}

/** The chart style's plot: made-up points in the draft's own types and colors. */
function ChartPlot({
  series,
  width,
  height,
}: {
  series: readonly SampleChartSeries[];
  width: number;
  height: number;
}) {
  return (
    <Svg width={width} height={height}>
      {series.map((s, i) => {
        const paths = widgetChartPaths(s.type, s.points, width, height);
        return (
          <React.Fragment key={i}>
            {paths.fill ? (
              <Path
                d={paths.fill}
                fill={s.color}
                fillOpacity={s.type === 'area' ? 0.2 : 0.85}
              />
            ) : null}
            {paths.line ? (
              <Path
                d={paths.line}
                stroke={s.color}
                strokeWidth={2}
                fill="none"
              />
            ) : null}
            {s.trend ? (
              <Path
                d={`M0 ${height * 0.65} L${width} ${height * 0.35}`}
                stroke={s.color}
                strokeOpacity={0.6}
                strokeDasharray="4 4"
                fill="none"
              />
            ) : null}
          </React.Fragment>
        );
      })}
    </Svg>
  );
}

/**
 * An approximation of the widget the draft describes, drawn with made-up
 * figures. It follows the same rules the widget does (style, metric count and
 * StandBy sizing) but is not pixel-exact: the system draws the real one.
 */
const WidgetPreview: React.FC<{
  draft: WidgetDraft;
  /** The saved custom report the draft draws, once loaded. */
  report?: CustomReportResponse;
}> = ({ draft, report }) => {
  const { t } = useTranslation();
  const labels = widgetMetricLabels(t);
  const accentColors = useWidgetAccentColors();
  const color = accentColors[draft.accent];
  const { width, height } = WIDGET_PREVIEW_SIZES[draft.family];
  const isLock = draft.family.startsWith('lock');
  const layout = previewLayout(draft);
  const radius = draft.family === 'lockCircular' ? 999 : isLock ? 16 : 24;

  const items: PreviewItem[] = draft.metrics.map((m) => ({
    key: m.metric,
    label: m.label?.trim() || widgetMetricName(m, labels),
    sample: isWidgetMetric(m.metric)
      ? WIDGET_PREVIEW_SAMPLES[m.metric]
      : WIDGET_PREVIEW_CUSTOM_SAMPLE,
    color: m.accent ? accentColors[m.accent] : color,
  }));
  const first = items[0];
  const title = layout.hasTitle
    ? draft.name.trim() ||
      t('widgets.preview.untitled', { defaultValue: 'New widget' })
    : null;

  const chartAccents = widgetMetricAccents(draft.accent, draft.metrics);
  const showsReport = draftShowsReport(draft);
  const allSeries: (SampleChartSeries & { label: string; latest: string })[] =
    showsReport
      ? (report?.config.series ?? []).map((s, i) => ({
          label: s.label,
          latest: '',
          color: customReportSeriesColor(s.color),
          type: s.chart,
          trend: s.trend ?? false,
          points: sampleWidgetPoints(i),
        }))
      : items.map((item, i) => ({
          label: item.label,
          latest: figure(item.sample),
          color: accentColors[chartAccents[i] ?? draft.accent],
          type: draft.chart.type,
          trend: draft.chart.trend,
          points: sampleWidgetPoints(i),
        }));
  const chartSeries = {
    all: allSeries,
    legend: allSeries.slice(0, WIDGET_CHART_LEGEND_ROWS[draft.family]),
  };

  const summary = showsReport
    ? (report?.name ?? '')
    : items.map((i) => `${i.label} ${figure(i.sample)}`).join(', ');

  const body = () => {
    if (!first) return null;

    if (draft.family === 'lockInline') {
      return (
        <Text className="text-sm text-text-primary" numberOfLines={1}>
          {`${first.label} ${figure(first.sample)}`}
        </Text>
      );
    }

    if (draft.family === 'lockCircular') {
      return (
        <View className="items-center justify-center">
          {draft.style === 'ring' && first.sample.progress !== undefined ? (
            <Ring
              progress={first.sample.progress}
              size={56}
              color={first.color}
            />
          ) : null}
          <Text
            className="absolute text-sm font-bold text-text-primary"
            numberOfLines={1}
          >
            {first.sample.number}
          </Text>
        </View>
      );
    }

    if (draft.style === 'chart') {
      const legendRow = 16;
      const plotWidth = width - layout.padding * 2;
      const plotHeight =
        layout.bodyHeight - chartSeries.legend.length * legendRow - 6;
      return (
        <View style={{ rowGap: 6 }}>
          <View>
            {chartSeries.legend.map((s, i) => (
              <View
                key={i}
                className="flex-row items-center"
                style={{ columnGap: 6, height: legendRow }}
              >
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: s.color,
                  }}
                />
                <Text
                  className="text-[11px] text-text-secondary flex-1"
                  numberOfLines={1}
                >
                  {s.label}
                </Text>
                {s.latest ? (
                  <Text
                    className="text-[11px] font-semibold text-text-primary"
                    numberOfLines={1}
                  >
                    {s.latest}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
          <ChartPlot
            series={chartSeries.all}
            width={plotWidth}
            height={plotHeight}
          />
        </View>
      );
    }

    if (draft.style === 'rings') {
      const accents = widgetMetricAccents(draft.accent, draft.metrics);
      const colors = accents.map((a) => accentColors[a]);
      // Wide families put the legend beside the rings; small keeps it below.
      const side = draft.family !== 'small';
      const legendHeight = items.length * 14 + (items.length - 1) * 4;
      const ringSize = side
        ? Math.min(layout.bodyHeight, 110)
        : Math.min(layout.bodyHeight - legendHeight - 6, 80);
      const legend = (
        <View style={{ rowGap: 4 }}>
          {items.map((item, i) => (
            <View
              key={item.key}
              className="flex-row items-center"
              style={{ columnGap: 6, height: 14 }}
            >
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: colors[i],
                }}
              />
              <Text
                className="text-[11px] text-text-secondary flex-1"
                numberOfLines={1}
              >
                {item.label}
              </Text>
              <Text
                className="text-[11px] font-semibold text-text-primary"
                numberOfLines={1}
              >
                {figure(item.sample)}
              </Text>
            </View>
          ))}
        </View>
      );
      return (
        <View
          className={side ? 'flex-row items-center' : 'items-center'}
          style={{ columnGap: 16, rowGap: 6 }}
        >
          <ConcentricRings
            size={ringSize}
            rings={items.map((item, i) => ({
              progress: item.sample.progress ?? 0,
              color: colors[i],
            }))}
          />
          <View style={side ? { flex: 1 } : { alignSelf: 'stretch' }}>
            {legend}
          </View>
        </View>
      );
    }

    if (draft.style === 'ring') {
      return (
        <View className="items-center">
          <View className="items-center justify-center">
            <Ring
              progress={first.sample.progress ?? 0}
              size={layout.ringSize}
              color={first.color}
            />
            <View className="absolute items-center">
              <Text className="text-lg font-bold text-text-primary">
                {first.sample.number}
              </Text>
              {first.sample.unit ? (
                <Text className="text-[10px] text-text-secondary">
                  {first.sample.unit}
                </Text>
              ) : null}
            </View>
          </View>
          <Text
            className="text-[11px] text-text-secondary"
            style={{ height: 16 }}
            numberOfLines={1}
          >
            {first.label}
          </Text>
          {items[1] ? (
            <Text
              className="text-xs text-text-primary"
              style={{ height: 18 }}
              numberOfLines={1}
            >
              {`${items[1].label} ${figure(items[1].sample)}`}
            </Text>
          ) : null}
        </View>
      );
    }

    if (draft.style === 'value') {
      return (
        <View className="items-center">
          <Text
            className="font-bold text-text-primary"
            style={{ fontSize: draft.standByFriendly ? 44 : 30 }}
            numberOfLines={1}
          >
            {figure(first.sample)}
          </Text>
          <Text
            className="text-xs text-text-secondary"
            style={{ height: 16 }}
            numberOfLines={1}
          >
            {first.label}
          </Text>
          {items[1] && !draft.standByFriendly ? (
            <Text
              className="text-sm text-text-primary"
              style={{ height: 22 }}
              numberOfLines={1}
            >
              {figure(items[1].sample)}
            </Text>
          ) : null}
        </View>
      );
    }

    if (draft.style === 'grid') {
      return (
        <View className="flex-row flex-wrap" style={{ rowGap: layout.tileGap }}>
          {items.map((item) => (
            <View
              key={item.key}
              className="w-1/2"
              style={{ height: layout.tileHeight }}
            >
              <Text
                className="text-[11px] text-text-secondary"
                numberOfLines={1}
              >
                {item.label}
              </Text>
              <Text
                className="text-base font-bold text-text-primary"
                numberOfLines={1}
              >
                {figure(item.sample)}
              </Text>
            </View>
          ))}
        </View>
      );
    }

    // bars and list: fixed-height rows so the budget in widgetPreviewLayout holds
    const compact = draft.family === 'lockRectangular';
    return (
      <View style={{ rowGap: layout.row.gap }}>
        {items.map((item) => (
          <View
            key={item.key}
            style={{ height: layout.row.height, justifyContent: 'center' }}
          >
            <View className="flex-row justify-between items-baseline">
              <Text
                className={
                  compact
                    ? 'text-[11px] text-text-secondary'
                    : 'text-xs text-text-secondary'
                }
                numberOfLines={1}
              >
                {item.label}
              </Text>
              <Text
                className={
                  compact
                    ? 'text-[11px] font-semibold text-text-primary'
                    : 'text-sm font-semibold text-text-primary'
                }
                numberOfLines={1}
              >
                {figure(item.sample)}
              </Text>
            </View>
            {draft.style === 'bars' && item.sample.progress !== undefined ? (
              <View style={{ marginTop: compact ? 0 : 2 }}>
                <Bar
                  progress={item.sample.progress}
                  color={item.color}
                  height={compact ? 3 : 6}
                />
              </View>
            ) : null}
          </View>
        ))}
      </View>
    );
  };

  // The shadow sits on the outer view; the inner one clips, so nothing the
  // body draws can spill past the widget's edge.
  return (
    <View
      accessible
      accessibilityLabel={t('widgets.preview.a11y', {
        defaultValue: 'Widget preview: {{summary}}',
        summary,
      })}
      className="self-center bg-surface shadow-sm"
      style={{ width, height, borderRadius: radius }}
    >
      <View
        style={{
          flex: 1,
          borderRadius: radius,
          overflow: 'hidden',
          padding: layout.padding,
          justifyContent: isLock ? 'center' : undefined,
          alignItems: draft.family === 'lockCircular' ? 'center' : undefined,
        }}
      >
        {title ? (
          <Text
            className="text-xs font-semibold"
            style={{ color, height: PREVIEW_TITLE_HEIGHT }}
            numberOfLines={1}
          >
            {title}
          </Text>
        ) : null}
        <View
          style={{
            flex: 1,
            justifyContent:
              isLock ||
              draft.style === 'ring' ||
              draft.style === 'rings' ||
              draft.style === 'value'
                ? 'center'
                : 'flex-start',
          }}
        >
          {body()}
        </View>
      </View>
    </View>
  );
};

export default WidgetPreview;
