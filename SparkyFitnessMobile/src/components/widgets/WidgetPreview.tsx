import React, { createContext, useContext, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View, type TextProps } from 'react-native';
import {
  isWidgetMetric,
  widgetMetricAccents,
  widgetMetricHistory,
  widgetSectionMaxMetrics,
  type CustomReportResponse,
  type WidgetChartOptions,
  type WidgetColor,
  type WidgetFamily,
  type WidgetLayoutMetric,
  type WidgetStyle,
} from '@workspace/shared';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';

import Icon from '../Icon';
import { useWidgetAccentColors } from '../../hooks/useWidgetAccentColors';
import { customReportSeriesColor } from '../../constants/customReportPalette';
import { withAlpha } from '../../utils/colors';
import {
  widgetColorValue,
  widgetInk,
  type WidgetInk,
} from '../../utils/widgetColors';
import {
  WIDGET_ACTION_ICONS,
  WIDGET_PREVIEW_CHANGE,
  WIDGET_PREVIEW_SAMPLES,
  WIDGET_CHART_LEGEND_ROWS,
  WIDGET_PREVIEW_SIZES,
  WIDGET_PREVIEW_CUSTOM_SAMPLE,
  type WidgetPreviewSample,
} from '../../constants/widgetBuilder';
import {
  CHART_FIGURE_HEIGHT,
  CHART_FOOTER_HEIGHT,
  CHART_GAP,
  PREVIEW_ACTION_COLUMN,
  chartFrame,
  PREVIEW_ACTION_GAP,
  PREVIEW_ACTION_HEIGHT,
  PREVIEW_SECTION_GAP,
  PREVIEW_TITLE_HEIGHT,
  previewLayout,
  previewSectionLayout,
  type PreviewLayout,
} from '../../utils/widgetPreviewLayout';
import {
  CHART_BAR_ALPHA,
  CHART_DOT_RADIUS,
  chartFillAlpha,
  sampleWidgetPoints,
  widgetChartPaths,
  type SampleChartSeries,
} from '../../utils/widgetChartPath';
import {
  draftShowsReport,
  widgetActionLabels,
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
  /** How it moved, when changes are shown. */
  change: string | null;
}

const figure = (sample: WidgetPreviewSample): string =>
  sample.unit ? `${sample.number} ${sample.unit}` : sample.number;

const withChange = (change: string | null, text: string): string =>
  change ? `${change}  ${text}` : text;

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
  const gradientId = useId();
  const goalY = (index: number) => height * (0.15 + index * 0.12);
  return (
    <Svg width={width} height={height}>
      {series.map((s, i) => {
        const paths = widgetChartPaths(s.type, s.points, width, height, {
          filled: series.length === 1,
        });
        const fadeId = `${gradientId}-${i}`;
        return (
          <React.Fragment key={i}>
            {paths.fill && paths.line ? (
              <>
                <Defs>
                  <LinearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
                    <Stop
                      offset="0"
                      stopColor={s.color}
                      stopOpacity={chartFillAlpha(s.type)}
                    />
                    <Stop offset="1" stopColor={s.color} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Path d={paths.fill} fill={`url(#${fadeId})`} />
              </>
            ) : paths.fill ? (
              <Path
                d={paths.fill}
                fill={s.color}
                fillOpacity={s.type === 'bar' ? CHART_BAR_ALPHA : 0.85}
              />
            ) : null}
            {paths.latestBar ? (
              <Path d={paths.latestBar} fill={s.color} />
            ) : null}
            {paths.line ? (
              <Path
                d={paths.line}
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                fill="none"
              />
            ) : null}
            {paths.dot ? (
              <Circle
                cx={paths.dot.x}
                cy={paths.dot.y}
                r={CHART_DOT_RADIUS}
                fill={s.color}
              />
            ) : null}
            {s.goal ? (
              <Path
                d={`M0 ${goalY(i)} L${width} ${goalY(i)}`}
                stroke={s.color}
                strokeOpacity={0.8}
                strokeDasharray="2 3"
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

const InkContext = createContext<WidgetInk | null>(null);

/**
 * Text in the theme's colors, or in ones that read on the background the
 * person picked. The tone comes from the class, so both stay in step.
 */
const Ink: React.FC<TextProps> = ({ className = '', style, ...props }) => {
  const ink = useContext(InkContext);
  const color = className.includes('text-text-secondary')
    ? ink?.secondary
    : ink?.primary;
  return (
    <Text
      {...props}
      className={className}
      style={color ? [style, { color }] : style}
    />
  );
};

/** What one widget, or one part of a mixed one, draws. */
interface PreviewPart {
  style: WidgetStyle;
  metrics: WidgetLayoutMetric[];
  chart: WidgetChartOptions;
}

const PartBody: React.FC<{
  part: PreviewPart;
  accent: WidgetColor;
  family: WidgetFamily;
  layout: PreviewLayout;
  standBy: boolean;
  /** "▼ 1.2 lb", when changes are on. */
  change: string | null;
  isSection?: boolean;
  hasActions: boolean;
  report: CustomReportResponse | undefined;
}> = ({
  part,
  accent,
  family,
  layout,
  standBy,
  change,
  isSection = false,
  hasActions,
  report,
}) => {
  const { t } = useTranslation();
  const labels = widgetMetricLabels(t);
  const accentColors = useWidgetAccentColors();
  const items: PreviewItem[] = part.metrics.map((m) => ({
    key: m.metric,
    label: m.label?.trim() || widgetMetricName(m, labels),
    sample: isWidgetMetric(m.metric)
      ? WIDGET_PREVIEW_SAMPLES[m.metric]
      : WIDGET_PREVIEW_CUSTOM_SAMPLE,
    color: widgetColorValue(m.accent ?? accent, accentColors),
    change: widgetMetricHistory(m.metric) ? change : null,
  }));
  const first = items[0];
  if (!first) return null;

  if (family === 'lockInline') {
    return (
      <Ink className="text-sm text-text-primary" numberOfLines={1}>
        {`${first.label} ${figure(first.sample)}`}
      </Ink>
    );
  }

  if (family === 'lockCircular') {
    return (
      <View className="items-center justify-center">
        {part.style === 'ring' && first.sample.progress !== undefined ? (
          <Ring
            progress={first.sample.progress}
            size={56}
            color={first.color}
          />
        ) : null}
        <Ink
          className="absolute text-sm font-bold text-text-primary"
          numberOfLines={1}
        >
          {first.sample.number}
        </Ink>
      </View>
    );
  }

  const chartAccents = widgetMetricAccents(accent, part.metrics);
  const allSeries: (SampleChartSeries & {
    label: string;
    latest: string;
  })[] =
    part.style !== 'chart'
      ? []
      : part.chart.reportId
        ? (report?.config.series ?? []).map((s, i) => ({
            label: s.label,
            latest: '',
            color: customReportSeriesColor(s.color),
            type: s.chart,
            trend: s.trend ?? false,
            goal: part.chart.goal && s.source.kind === 'metric',
            points: sampleWidgetPoints(i),
          }))
        : items.map((item, i) => ({
            label: item.label,
            latest: withChange(item.change, figure(item.sample)),
            color: widgetColorValue(chartAccents[i] ?? accent, accentColors),
            type: part.chart.type,
            trend: part.chart.trend,
            goal: part.chart.goal,
            points: sampleWidgetPoints(i),
          }));
  const legendRows = isSection
    ? widgetSectionMaxMetrics(family, 'chart')
    : WIDGET_CHART_LEGEND_ROWS[family];
  const chartSeries = {
    all: allSeries,
    legend: allSeries.slice(0, legendRows),
  };

  if (part.style === 'chart') {
    const plotWidth = layout.bodyWidth;
    const frame = chartFrame({
      family,
      isSection,
      hasActions,
      seriesCount: chartSeries.all.length,
      legendRows: chartSeries.legend.length,
      bodyHeight: layout.bodyHeight,
    });
    const only = chartSeries.all[0];
    // A saved report is not a number of the widget, so it has a made-up figure.
    const sample = part.chart.reportId
      ? WIDGET_PREVIEW_CUSTOM_SAMPLE
      : first.sample;
    return (
      <View>
        {(frame.hero ? chartSeries.all : chartSeries.legend).map((s, i) => (
          <View
            key={i}
            className="flex-row items-center"
            style={{ columnGap: 6, height: 16 }}
          >
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: s.color,
              }}
            />
            <Ink
              className="text-[11px] text-text-secondary flex-1"
              numberOfLines={1}
            >
              {s.label}
            </Ink>
            {s.latest && !frame.hero ? (
              <Ink
                className="text-[11px] font-semibold text-text-primary"
                numberOfLines={1}
              >
                {s.latest}
              </Ink>
            ) : null}
          </View>
        ))}
        {frame.hero && only ? (
          <View
            className="flex-row items-center"
            style={{ columnGap: 4, height: CHART_FIGURE_HEIGHT }}
          >
            <Ink
              className="text-[22px] font-bold text-text-primary"
              numberOfLines={1}
            >
              {sample.number}
            </Ink>
            {sample.unit ? (
              <Ink className="text-xs text-text-secondary" numberOfLines={1}>
                {sample.unit}
              </Ink>
            ) : null}
            {!part.chart.reportId && first.change ? (
              <Ink
                className="text-[11px] text-text-secondary"
                style={{ marginLeft: 4 }}
                numberOfLines={1}
              >
                {first.change}
              </Ink>
            ) : null}
          </View>
        ) : null}
        <View style={{ marginTop: CHART_GAP }}>
          <ChartPlot
            series={chartSeries.all}
            width={plotWidth}
            height={frame.plotHeight}
          />
        </View>
        {frame.footer ? (
          <Ink
            className="text-[10px] text-text-secondary"
            style={{ height: CHART_FOOTER_HEIGHT }}
            numberOfLines={1}
          >
            {t('widgets.editor.chartDays', {
              defaultValue_one: '{{count}} day',
              defaultValue_other: '{{count}} days',
              defaultValue: '{{count}} days',
              count: part.chart.days,
            })}
          </Ink>
        ) : null}
      </View>
    );
  }

  if (part.style === 'rings') {
    const accents = widgetMetricAccents(accent, part.metrics);
    const colors = accents.map((a) => widgetColorValue(a, accentColors));
    // Wide families put the legend beside the rings; small keeps it below.
    const side = isSection ? family === 'large' : family !== 'small';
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
            <Ink
              className="text-[11px] text-text-secondary flex-1"
              numberOfLines={1}
            >
              {item.label}
            </Ink>
            <Ink
              className="text-[11px] font-semibold text-text-primary"
              numberOfLines={1}
            >
              {figure(item.sample)}
            </Ink>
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

  if (part.style === 'ring') {
    return (
      <View className="items-center">
        <View className="items-center justify-center">
          <Ring
            progress={first.sample.progress ?? 0}
            size={layout.ringSize}
            color={first.color}
          />
          <View className="absolute items-center">
            <Ink className="text-lg font-bold text-text-primary">
              {first.sample.number}
            </Ink>
            {first.sample.unit ? (
              <Ink className="text-[10px] text-text-secondary">
                {first.sample.unit}
              </Ink>
            ) : null}
          </View>
        </View>
        <Ink
          className="text-[11px] text-text-secondary"
          style={{ height: 16 }}
          numberOfLines={1}
        >
          {withChange(first.change, first.label)}
        </Ink>
        {items[1] ? (
          <Ink
            className="text-xs text-text-primary"
            style={{ height: 18 }}
            numberOfLines={1}
          >
            {`${items[1].label} ${figure(items[1].sample)}`}
          </Ink>
        ) : null}
      </View>
    );
  }

  if (part.style === 'value') {
    return (
      <View className="items-center">
        <Ink
          className="font-bold text-text-primary"
          style={{ fontSize: standBy ? 44 : 30 }}
          numberOfLines={1}
        >
          {figure(first.sample)}
        </Ink>
        <Ink
          className="text-xs text-text-secondary"
          style={{ height: 16 }}
          numberOfLines={1}
        >
          {first.label}
        </Ink>
        {first.change ? (
          <Ink
            className="text-[11px] text-text-secondary"
            style={{ height: 14 }}
            numberOfLines={1}
          >
            {first.change}
          </Ink>
        ) : null}
        {items[1] && !standBy ? (
          <Ink
            className="text-sm text-text-primary"
            style={{ height: 22 }}
            numberOfLines={1}
          >
            {figure(items[1].sample)}
          </Ink>
        ) : null}
      </View>
    );
  }

  if (part.style === 'grid') {
    return (
      <View className="flex-row flex-wrap" style={{ rowGap: layout.tileGap }}>
        {items.map((item) => (
          <View
            key={item.key}
            style={{
              height: layout.tileHeight,
              width: isSection ? `${100 / items.length}%` : '50%',
            }}
          >
            <Ink className="text-[11px] text-text-secondary" numberOfLines={1}>
              {item.label}
            </Ink>
            <Ink
              className="text-base font-bold text-text-primary"
              numberOfLines={1}
            >
              {withChange(item.change, figure(item.sample))}
            </Ink>
          </View>
        ))}
      </View>
    );
  }

  // bars and list: fixed-height rows so the budget in widgetPreviewLayout holds
  const compact = family === 'lockRectangular';
  return (
    <View style={{ rowGap: layout.row.gap }}>
      {items.map((item) => (
        <View
          key={item.key}
          style={{ height: layout.row.height, justifyContent: 'center' }}
        >
          <View className="flex-row justify-between items-baseline">
            <Ink
              className={
                compact
                  ? 'text-[11px] text-text-secondary'
                  : 'text-xs text-text-secondary'
              }
              numberOfLines={1}
            >
              {item.label}
            </Ink>
            <Ink
              className={
                compact
                  ? 'text-[11px] font-semibold text-text-primary'
                  : 'text-sm font-semibold text-text-primary'
              }
              numberOfLines={1}
            >
              {withChange(item.change, figure(item.sample))}
            </Ink>
          </View>
          {part.style === 'bars' && item.sample.progress !== undefined ? (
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

/** The widget's buttons: icons only on a small widget, with names on the others. */
const PreviewActions: React.FC<{ draft: WidgetDraft; color?: string }> = ({
  draft,
  color,
}) => {
  const { t } = useTranslation();
  const labels = widgetActionLabels(t);
  const beside = draft.family === 'medium';
  return (
    <View
      className={beside ? 'justify-center' : 'flex-row'}
      style={{
        gap: PREVIEW_ACTION_GAP,
        ...(beside
          ? { width: PREVIEW_ACTION_COLUMN }
          : { marginTop: PREVIEW_ACTION_GAP }),
      }}
    >
      {draft.actions.map((action) => (
        <View
          key={action}
          className="flex-row items-center justify-center rounded-full px-1.5"
          style={{
            flex: beside ? undefined : 1,
            height: PREVIEW_ACTION_HEIGHT,
            columnGap: 3,
            backgroundColor: color ? withAlpha(color, 0.2) : undefined,
          }}
        >
          <Icon name={WIDGET_ACTION_ICONS[action]} size={12} color={color} />
          {draft.family !== 'small' ? (
            <Ink
              className="text-[10px] font-semibold text-text-primary shrink"
              numberOfLines={1}
            >
              {labels[action]}
            </Ink>
          ) : null}
        </View>
      ))}
    </View>
  );
};

/** The background the person picked, behind everything the widget draws. */
const PreviewBackground: React.FC<{ ink: WidgetInk }> = ({ ink }) => (
  <View className="absolute inset-0">
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id="widgetBackground" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={ink.from} />
          <Stop offset="1" stopColor={ink.to} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#widgetBackground)" />
    </Svg>
  </View>
);

/**
 * An approximation of the widget the draft describes, drawn with made-up
 * figures. It follows the same rules the widget does (style, metric count and
 * StandBy sizing) but is not pixel-exact: the system draws the real one.
 */
const WidgetPreview: React.FC<{
  draft: WidgetDraft;
  /** Saved custom reports, for charts that draw one. */
  reports?: readonly CustomReportResponse[];
}> = ({ draft, reports = [] }) => {
  const { t } = useTranslation();
  const labels = widgetMetricLabels(t);
  const accentColors = useWidgetAccentColors();
  const color = widgetColorValue(draft.accent, accentColors);
  const { width, height } = WIDGET_PREVIEW_SIZES[draft.family];
  const isLock = draft.family.startsWith('lock');
  const layout = previewLayout(draft);
  const radius = draft.family === 'lockCircular' ? 999 : isLock ? 16 : 24;
  const ink = isLock ? null : widgetInk(draft.background);
  const isMixed = draft.style === 'mixed';
  const reportOf = (chart: WidgetChartOptions | undefined) =>
    reports.find((report) => report.id === chart?.reportId);

  const title = layout.hasTitle
    ? draft.name.trim() ||
      t('widgets.preview.untitled', { defaultValue: 'New widget' })
    : null;

  const showsReport = draftShowsReport(draft);
  const summary = showsReport
    ? (reportOf(draft.chart)?.name ?? '')
    : draft.metrics
        .map((m) => {
          const sample = isWidgetMetric(m.metric)
            ? WIDGET_PREVIEW_SAMPLES[m.metric]
            : WIDGET_PREVIEW_CUSTOM_SAMPLE;
          return `${m.label?.trim() || widgetMetricName(m, labels)} ${figure(sample)}`;
        })
        .join(', ');
  const shared = {
    accent: draft.accent,
    family: draft.family,
    standBy: draft.standByFriendly,
    change: draft.change ? WIDGET_PREVIEW_CHANGE : null,
    hasActions: draft.actions.length > 0,
  };
  const actions =
    draft.actions.length > 0 ? (
      <PreviewActions draft={draft} color={color} />
    ) : null;

  const body = isMixed ? (
    <View
      className={draft.family === 'medium' ? 'flex-row' : undefined}
      style={{ gap: PREVIEW_SECTION_GAP }}
    >
      {draft.sections.map((section, i) => {
        const box = previewSectionLayout(draft, section, layout);
        return (
          <View
            key={i}
            style={{
              width: box.bodyWidth,
              height: box.bodyHeight,
              justifyContent: 'center',
            }}
          >
            <PartBody
              {...shared}
              part={{ ...section, chart: section.chart ?? draft.chart }}
              layout={box}
              isSection
              report={reportOf(section.chart)}
            />
          </View>
        );
      })}
    </View>
  ) : (
    <PartBody
      {...shared}
      part={draft}
      layout={layout}
      report={reportOf(draft.chart)}
    />
  );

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
      <InkContext.Provider value={ink}>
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
          {ink ? <PreviewBackground ink={ink} /> : null}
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
            className="flex-1 flex-row"
            style={{ gap: PREVIEW_SECTION_GAP }}
          >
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
              {body}
            </View>
            {draft.family === 'medium' ? actions : null}
          </View>
          {draft.family === 'medium' ? null : actions}
        </View>
      </InkContext.Provider>
    </View>
  );
};

export default WidgetPreview;
