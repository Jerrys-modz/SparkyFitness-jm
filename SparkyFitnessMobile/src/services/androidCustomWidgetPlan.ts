import type { TFunction } from 'i18next';
import {
  normalizeWidgetLayout,
  widgetChangeKey,
  widgetDrawnParts,
  widgetMetricAccents,
  widgetSectionMaxMetrics,
  type EnergyUnit,
  type WidgetAccent,
  type WidgetAction,
  type WidgetChart,
  type WidgetChartSeries,
  type WidgetColor,
  type WidgetDataSnapshot,
  type WidgetFamily,
  type WidgetLayout,
  type WidgetLayoutMetric,
  type WidgetMetricValue,
} from '@workspace/shared';

import {
  WIDGET_CHART_LEGEND_ROWS,
  WIDGET_PREVIEW_SIZES,
} from '../constants/widgetBuilder';
import { formatLocalizedNumber } from '../localization';
import { energyUnitLabel, formatEnergyNumber } from '../utils/energyUnit';
import { formatHoursMinutes } from '../utils/fasting';
import {
  draftFromLayout,
  widgetMetricLabels,
  widgetMetricName,
} from '../utils/widgetBuilder';
import {
  CHART_BAR_ALPHA,
  CHART_DOT_RADIUS,
  chartFillAlpha,
  widgetChartPaths,
  widgetChartX,
  widgetChartY,
} from '../utils/widgetChartPath';
import {
  androidWidgetColor,
  widgetColorValue,
  widgetInk,
} from '../utils/widgetColors';
import {
  CHART_FIGURE_HEIGHT,
  CHART_FOOTER_HEIGHT,
  CHART_GAP,
  PREVIEW_SECTION_GAP,
  chartFrame,
  previewLayout,
  previewSectionLayout,
  type PreviewLayout,
} from '../utils/widgetPreviewLayout';

/**
 * Custom widgets on Android. Everything a widget shows (styles, texts, units,
 * colors, sizes, links) is decided here and sent as a small tree of boxes,
 * texts and drawn shapes; `CustomWidget.kt.tmpl` only paints it, scaled to the
 * size the widget was placed at. A new style or number therefore needs no
 * Kotlin. iOS draws the same layouts in customWidget.swift.
 */

/** Jetpack Glance drops anything after the tenth child of a row or column. */
export const ANDROID_WIDGET_MAX_CHILDREN = 10;

/** A figure the widget's own buttons change while the app is closed. */
type Live = 'water';

interface NodeLayout {
  /** Takes the space its siblings leave. */
  grow?: boolean;
  /** Fixed size; without one a node is as big as what it holds. */
  w?: number;
  h?: number;
  /** Only as wide as its content; everything else in a column fills it. */
  wrap?: boolean;
  /** Fills its parent's height. */
  tall?: boolean;
  /** Space above and before the node. */
  top?: number;
  left?: number;
  /** Where a tap opens the app: a path, as in the snapshot's `links`. */
  link?: string;
}

export interface WidgetTextNode extends NodeLayout {
  k: 'text';
  s: string;
  size: number;
  bold?: boolean;
  /** `ink` and `soft` follow the background; anything else is `#aarrggbb`. */
  color: string;
  align?: 'center' | 'end';
  /** A sentence, on as many as three lines. */
  wraps?: boolean;
  /** What to show once the plan's day is over. */
  stale?: string;
  live?: Live;
  /** The unit written after a `live` figure, for a text that holds both. */
  unit?: string;
}

/** The running fast, counted by the phone itself. */
export interface WidgetClockNode extends NodeLayout {
  k: 'clock';
  size: number;
  align?: 'center' | 'end';
  /** Epoch seconds, for a phone whose fasting snapshot is missing. */
  start?: number;
}

export interface WidgetShape {
  /** An SVG path in the node's own `vw` by `vh` box. */
  d: string;
  color: string;
  /** Line width; without one the shape is filled. */
  line?: number;
  dash?: [number, number];
  /** Fades the fill out from the top of the shape to its bottom. */
  fade?: boolean;
  /** Draw only this much of the line, 0 to 1. Zero once the day is over. */
  trim?: number;
  live?: Live;
}

export interface WidgetDrawNode extends NodeLayout {
  k: 'draw';
  vw: number;
  vh: number;
  /** Fill the space given instead of keeping the proportions. */
  stretch?: boolean;
  shapes: WidgetShape[];
}

export interface WidgetGroupNode extends NodeLayout {
  k: 'col' | 'row' | 'box';
  children: WidgetNode[];
  /** Children in the middle across the group; `box` always centers. */
  center?: boolean;
}

export type WidgetNode =
  WidgetTextNode | WidgetClockNode | WidgetDrawNode | WidgetGroupNode;

export interface AndroidWidgetSizePlan {
  /** The size this is laid out for. */
  w: number;
  h: number;
  padding: number;
  background?: { from: string; to: string; ink: string; soft: string };
  /** Where a tap outside every number goes; the app's start without one. */
  link?: string;
  body: WidgetNode;
  actions: WidgetAction[];
  /** Buttons go in a column beside the numbers instead of a row under them. */
  actionsBeside: boolean;
  /** Small widgets only have room for the buttons' icons. */
  actionLabels: boolean;
  actionColor: string;
}

export interface AndroidWidgetPlan {
  id: string;
  name: string;
  /** One for each size it can be placed at; the phone picks the closest. */
  sizes: Record<'small' | 'medium' | 'large', AndroidWidgetSizePlan>;
}

export interface AndroidWidgetPlans {
  /** The day the figures are for; on another day `stale` texts show. */
  date: string;
  plans: AndroidWidgetPlan[];
}

export type WidgetAccentColors = Record<WidgetAccent, string | undefined>;

const EMPTY = '–';
const DOT = 'M0 4 A4 4 0 1 0 8 4 A4 4 0 1 0 0 4 Z';

const text = (
  s: string,
  size: number,
  options: Partial<WidgetTextNode> = {}
): WidgetTextNode => ({ k: 'text', s, size, color: 'ink', ...options });

const group = (
  k: WidgetGroupNode['k'],
  children: WidgetNode[],
  options: Partial<WidgetGroupNode> = {}
): WidgetGroupNode => ({ k, children, ...options });

interface Figure {
  text: string;
  unit: string;
}

/** A snapshot value written out, as the figure and its unit. */
export function widgetFigure(
  value: WidgetMetricValue,
  energyUnit: EnergyUnit,
  t: TFunction
): Figure {
  const number = (digits: number) =>
    formatLocalizedNumber(value.value, { maximumFractionDigits: digits });
  switch (value.unit) {
    case 'text':
      return { text: value.text ?? EMPTY, unit: value.unitText ?? '' };
    case 'energy':
      return {
        text: formatEnergyNumber(value.value, energyUnit),
        unit: energyUnitLabel(energyUnit, t),
      };
    case 'g':
      return {
        text: number(0),
        unit: t('widgets.units.g', { defaultValue: 'g' }),
      };
    case 'ml':
      return {
        text: number(0),
        unit: t('widgets.units.ml', { defaultValue: 'ml' }),
      };
    // Whole ounces and tenths of a liter, as the water widget writes them.
    case 'oz':
      return {
        text: number(0),
        unit: t('widgets.units.oz', { defaultValue: 'oz' }),
      };
    case 'liter':
      return {
        text: number(1),
        unit: t('widgets.units.liter', { defaultValue: 'L' }),
      };
    case 'kg':
      return {
        text: number(1),
        unit: t('widgets.units.kg', { defaultValue: 'kg' }),
      };
    case 'lb':
      return {
        text: number(1),
        unit: t('widgets.units.lb', { defaultValue: 'lb' }),
      };
    case 'st_lb': {
      // Rounded before the split, so it never reads "9st 14lb".
      const tenths = Math.round(value.value * 10);
      return {
        text: t('widgets.units.stonesPounds', {
          defaultValue: '{{stones}}st {{pounds}}lb',
          stones: formatLocalizedNumber(Math.floor(tenths / 140)),
          pounds: formatLocalizedNumber((tenths % 140) / 10, {
            maximumFractionDigits: 1,
          }),
        }),
        unit: '',
      };
    }
    case 'bpm':
      return {
        text: number(0),
        unit: t('widgets.units.bpm', { defaultValue: 'bpm' }),
      };
    case 'min':
      return {
        text: number(0),
        unit: t('widgets.units.min', { defaultValue: 'min' }),
      };
    default:
      return { text: number(0), unit: '' };
  }
}

interface Context {
  snapshot: WidgetDataSnapshot | null;
  colors: WidgetAccentColors;
  t: TFunction;
}

/** One number, ready to place. */
interface Item {
  label: string;
  color: string;
  track: string;
  link?: string;
  /** Absent for a number with nothing to measure against. */
  progress?: number;
  live?: Live;
  /** "▼ 1.2 lb" */
  change?: string;
  figure: (
    size: number,
    options?: { align?: 'center' | 'end'; top?: number; left?: number }
  ) => WidgetNode;
  /** The unit alone, for a ring that puts it under the figure. */
  unit: string;
  number: (size: number) => WidgetNode;
}

const TRACK_ALPHA = 0.2;

/** A small widget is one tap target; the bigger ones link each number. */
const ownLink = (
  layout: WidgetLayout,
  link: string | undefined
): string | undefined => (layout.family === 'small' ? undefined : link);

function buildItem(
  { metric, label, name }: WidgetLayoutMetric,
  color: WidgetColor,
  layout: WidgetLayout,
  { snapshot, colors, t }: Context
): Item {
  const value = snapshot?.metrics[metric];
  const resolved = widgetColorValue(color, colors);
  const live = metric === 'water' && value ? 'water' : undefined;
  const isSleep = metric === 'sleep_duration';
  const shown: Figure = !value
    ? { text: EMPTY, unit: '' }
    : isSleep
      ? { text: formatHoursMinutes(value.value * 60_000, t), unit: '' }
      : widgetFigure(value, snapshot?.energyUnit ?? 'kcal', t);
  const change = layout.change
    ? snapshot?.changes?.[widgetChangeKey(layout.change, metric)]
    : undefined;
  const isClock = metric === 'fasting_elapsed';

  const clock = (
    size: number,
    options: { align?: 'center' | 'end'; top?: number; left?: number } = {}
  ): WidgetClockNode => ({
    k: 'clock',
    size,
    // "123:45:06" at this size; a row gives a fixed box room beside its label.
    w: Math.ceil(size * 4.8),
    h: Math.ceil(size * 1.4),
    ...(value ? { start: value.value } : {}),
    ...options,
  });

  return {
    label:
      label?.trim() ||
      widgetMetricName({ metric, name }, widgetMetricLabels(t)),
    color: androidWidgetColor(resolved),
    track: androidWidgetColor(resolved, TRACK_ALPHA),
    link: ownLink(layout, snapshot?.links?.[metric]),
    progress: value?.progress,
    live,
    unit: isClock ? '' : shown.unit,
    change: change
      ? change.direction === 'same'
        ? '='
        : [change.direction === 'up' ? '▲' : '▼', change.text, change.unitText]
            .filter(Boolean)
            .join(' ')
      : undefined,
    figure: (size, options = {}) =>
      isClock
        ? clock(size, options)
        : text([shown.text, shown.unit].filter(Boolean).join(' '), size, {
            bold: true,
            stale: EMPTY,
            ...(live ? { live, unit: shown.unit } : {}),
            ...options,
          }),
    number: (size) =>
      isClock
        ? // Hours, minutes and seconds are wider than a figure.
          clock(size * 0.7, { align: 'center' })
        : text(shown.text, size, {
            bold: true,
            stale: EMPTY,
            align: 'center',
            ...(live ? { live } : {}),
          }),
  };
}

const n = (value: number): string => value.toFixed(2);

/** A whole circle from the top, clockwise. */
function circle(center: number, radius: number): string {
  return (
    `M${n(center)} ${n(center - radius)} ` +
    `A${n(radius)} ${n(radius)} 0 1 1 ${n(center)} ${n(center + radius)} ` +
    `A${n(radius)} ${n(radius)} 0 1 1 ${n(center)} ${n(center - radius)}`
  );
}

/** A line and the part of it reached so far. */
function progressShapes(d: string, line: number, item: Item): WidgetShape[] {
  return [
    { d, line, color: item.track },
    {
      d,
      line,
      color: item.color,
      trim: item.progress ?? 0,
      ...(item.live ? { live: item.live } : {}),
    },
  ];
}

function rings(items: Item[], size: number, line: number): WidgetDrawNode {
  const gap = line * 0.35;
  return {
    k: 'draw',
    w: size,
    h: size,
    vw: size,
    vh: size,
    shapes: items.flatMap((item, i) =>
      progressShapes(
        circle(size / 2, (size - line) / 2 - i * (line + gap)),
        line,
        item
      )
    ),
  };
}

function bar(item: Item, width: number, height: number): WidgetDrawNode {
  const y = height / 2;
  return {
    k: 'draw',
    h: height,
    vw: width,
    vh: height,
    stretch: true,
    shapes: progressShapes(`M${y} ${y} L${width - y} ${y}`, height, item),
  };
}

const dot = (color: string): WidgetDrawNode => ({
  k: 'draw',
  w: 8,
  h: 8,
  vw: 8,
  vh: 8,
  shapes: [{ d: DOT, color }],
});

const soft = (
  s: string,
  size: number,
  options: Partial<WidgetTextNode> = {}
): WidgetTextNode => text(s, size, { color: 'soft', ...options });

const changeText = (item: Item, size: number): WidgetTextNode[] =>
  item.change ? [soft(item.change, size, { left: 6, stale: '' })] : [];

/** "● Protein ............ 92 g" */
function labelRow(
  item: Item,
  sizes: { label: number; value: number },
  options: { dot: boolean; height?: number; top?: number }
): WidgetGroupNode {
  return group(
    'row',
    [
      ...(options.dot ? [dot(item.color)] : []),
      soft(item.label, sizes.label, {
        grow: true,
        ...(options.dot ? { left: 6 } : {}),
      }),
      ...changeText(item, sizes.label - 1),
      item.figure(sizes.value, { align: 'end', left: 6 }),
    ],
    { center: true, h: options.height, top: options.top, link: item.link }
  );
}

function ringBody(items: Item[], box: PreviewLayout): WidgetNode {
  const [first, second] = items;
  if (!first) return group('col', []);
  const size = box.ringSize;
  return group(
    'col',
    [
      group(
        'box',
        [
          rings([first], size, size * 0.11),
          group(
            'col',
            [
              first.number(size * 0.24),
              ...(first.unit
                ? [
                    soft(first.unit, size * 0.12, {
                      align: 'center',
                      stale: '',
                    }),
                  ]
                : []),
            ],
            { center: true }
          ),
        ],
        { w: size, h: size, link: first.link }
      ),
      soft([first.label, first.change].filter(Boolean).join(' '), 11, {
        align: 'center',
        top: 2,
        stale: first.label,
      }),
      ...(second
        ? [
            group('row', [soft(`${second.label} `, 11), second.figure(12)], {
              center: true,
              wrap: true,
              link: second.link,
            }),
          ]
        : []),
    ],
    { center: true }
  );
}

function valueBody(
  items: Item[],
  layout: WidgetLayout,
  { t }: Context
): WidgetNode {
  const [first, second] = items;
  if (!first) return group('col', []);
  const period =
    layout.change === 'month'
      ? t('widgets.editor.changeMonth', { defaultValue: 'Last month' })
      : t('widgets.editor.changeWeek', { defaultValue: 'Last week' });
  return group(
    'col',
    [
      first.figure(28, { align: 'center' }),
      soft(first.label, 12, { align: 'center' }),
      ...(first.change
        ? [
            soft(`${first.change} · ${period}`, 11, {
              align: 'center',
              stale: '',
            }),
          ]
        : []),
      ...(second
        ? [
            group('row', [soft(`${second.label} `, 12), second.figure(14)], {
              center: true,
              wrap: true,
              top: 4,
              link: second.link,
            }),
          ]
        : []),
    ],
    { center: true, link: first.link }
  );
}

function ringsBody(
  items: Item[],
  layout: WidgetLayout,
  box: PreviewLayout,
  isSection: boolean
): WidgetNode {
  // Wide shapes put the names beside the rings; narrow ones under them.
  const beside = isSection
    ? layout.family === 'large'
    : layout.family !== 'small';
  const legendHeight = items.length * 16;
  const size = beside
    ? Math.min(box.bodyHeight, layout.family === 'large' ? 150 : 110)
    : Math.min(box.bodyHeight - legendHeight - 8, 90);
  const legend = items.map((item) =>
    labelRow(item, { label: 11, value: 11 }, { dot: true, height: 16 })
  );
  const drawn = rings(items, size, size / (items.length * 2 + 3));
  return beside
    ? group('row', [drawn, group('col', legend, { grow: true, left: 14 })], {
        center: true,
      })
    : group('col', [drawn, group('col', legend, { top: 6 })], { center: true });
}

function barsBody(items: Item[], box: PreviewLayout): WidgetNode {
  const compact = box.row.height < 30;
  return group(
    'col',
    items.map((item, i) =>
      group(
        'col',
        [
          labelRow(
            item,
            compact ? { label: 11, value: 12 } : { label: 12, value: 13 },
            { dot: false }
          ),
          // A number with no goal has no bar to fill.
          ...(item.progress !== undefined
            ? [bar(item, box.bodyWidth, compact ? 5 : 6)]
            : []),
        ],
        { top: i > 0 ? box.row.gap : undefined }
      )
    )
  );
}

function listBody(items: Item[], box: PreviewLayout): WidgetNode {
  return group(
    'col',
    items.map((item, i) =>
      labelRow(
        item,
        { label: 12, value: 14 },
        {
          dot: true,
          height: box.row.height,
          top: i > 0 ? box.row.gap : undefined,
        }
      )
    )
  );
}

function gridBody(
  items: Item[],
  layout: WidgetLayout,
  box: PreviewLayout,
  isSection: boolean
): WidgetNode {
  const perRow = isSection ? items.length : 2;
  // A part of a medium widget is only half or a third of it wide.
  const size = !isSection ? 18 : layout.family === 'medium' ? 11 : 15;
  const rows: Item[][] = [];
  for (let i = 0; i < items.length; i += perRow) {
    rows.push(items.slice(i, i + perRow));
  }
  return group(
    'col',
    rows.map((row, i) =>
      group(
        'row',
        [
          ...row.map((item, column) =>
            group(
              'col',
              [
                group(
                  'row',
                  [dot(item.color), soft(item.label, 11, { left: 5 })],
                  {
                    center: true,
                  }
                ),
                group('row', [item.figure(size), ...changeText(item, 10)], {
                  center: true,
                }),
              ],
              {
                grow: true,
                left: column > 0 ? 6 : undefined,
                link: item.link,
              }
            )
          ),
          // Keeps a lone tile in its own column.
          ...(row.length < perRow ? [group('col', [], { grow: true })] : []),
        ],
        { top: i > 0 ? box.tileGap : undefined }
      )
    )
  );
}

function chartBody(
  layout: WidgetLayout,
  box: PreviewLayout,
  isSection: boolean,
  hasActions: boolean,
  { snapshot, colors, t }: Context
): WidgetNode {
  const chart: WidgetChart | undefined = snapshot?.charts?.[layout.id];
  if (!chart || chart.series.length === 0) {
    return soft(
      t('widgets.chartEmpty', {
        defaultValue: 'No chart data yet. Open SparkyFitness to update.',
      }),
      12,
      { align: 'center', wraps: true }
    );
  }
  // A size that fits fewer numbers draws fewer; a saved report is drawn whole.
  const drawn = layout.chart?.reportId
    ? chart.series
    : chart.series.slice(0, layout.metrics.length);
  const legendRows = isSection
    ? widgetSectionMaxMetrics(layout.family, 'chart')
    : WIDGET_CHART_LEGEND_ROWS[layout.family];
  const legend = drawn.slice(0, legendRows);
  const width = box.bodyWidth;
  const frame = chartFrame({
    family: layout.family,
    isSection,
    hasActions,
    seriesCount: drawn.length,
    legendRows: legend.length,
    bodyHeight: box.bodyHeight,
  });
  const height = frame.plotHeight;
  const colorOf = (series: WidgetChartSeries, alpha?: number) =>
    androidWidgetColor(
      widgetColorValue(series.color as WidgetColor, colors),
      alpha
    );
  const shapes = drawn.flatMap((series): WidgetShape[] => {
    const paths = widgetChartPaths(series.type, series.points, width, height, {
      baseline: series.baseline,
      filled: drawn.length === 1,
    });
    const isBar = series.type === 'bar';
    const [start, end] = series.trend ?? [];
    const level = (y: number) => widgetChartY(y, height).toFixed(1);
    return [
      ...(paths.fill
        ? [
            paths.line
              ? {
                  d: paths.fill,
                  fade: true,
                  color: colorOf(series, chartFillAlpha(series.type)),
                }
              : {
                  d: paths.fill,
                  color: colorOf(series, isBar ? CHART_BAR_ALPHA : 0.85),
                },
          ]
        : []),
      ...(paths.latestBar
        ? [{ d: paths.latestBar, color: colorOf(series) }]
        : []),
      ...(paths.line
        ? [{ d: paths.line, line: 2, color: colorOf(series) }]
        : []),
      // A line's round end rather than a circle, which a resized widget would
      // stretch.
      ...(paths.dot
        ? [
            {
              d: `M${paths.dot.x.toFixed(1)} ${paths.dot.y.toFixed(1)} h0.01`,
              line: CHART_DOT_RADIUS * 2,
              color: colorOf(series),
            },
          ]
        : []),
      ...(series.goal !== undefined
        ? [
            {
              d: `M0 ${level(series.goal)} H${width}`,
              line: 1,
              dash: [2, 3] as [number, number],
              color: colorOf(series, 0.8),
            },
          ]
        : []),
      ...(start && end
        ? [
            {
              d:
                `M${widgetChartX(start[0], width).toFixed(1)} ${level(start[1])} ` +
                `L${widgetChartX(end[0], width).toFixed(1)} ${level(end[1])}`,
              line: 1.5,
              dash: [4, 4] as [number, number],
              color: colorOf(series, 0.6),
            },
          ]
        : []),
    ];
  });
  const changeOf = (series: WidgetChartSeries): string =>
    layout.change && series.change && series.change.direction !== 'same'
      ? `${series.change.direction === 'up' ? '▲' : '▼'} ${series.change.text}`
      : '';
  const [only] = drawn;
  const figure = only?.figure ?? { text: only?.latest ?? '', unitText: '' };
  const head: WidgetNode[] =
    frame.hero && only
      ? [
          group(
            'row',
            [dot(colorOf(only)), soft(only.label, 11, { grow: true, left: 6 })],
            { center: true, h: 16 }
          ),
          group(
            'row',
            [
              text(figure.text, 22, { bold: true }),
              ...(figure.unitText
                ? [soft(figure.unitText, 12, { left: 4 })]
                : []),
              soft(changeOf(only), 11, { grow: true, left: 8 }),
            ],
            { center: true, h: CHART_FIGURE_HEIGHT }
          ),
        ]
      : legend.map((series) => {
          const change = changeOf(series);
          return group(
            'row',
            [
              dot(colorOf(series)),
              soft(series.label, 11, { grow: true, left: 6 }),
              ...(change ? [soft(change, 10, { left: 6 })] : []),
              text(series.latest, 11, { bold: true, align: 'end', left: 6 }),
            ],
            { center: true, h: 16 }
          );
        });
  return group(
    'col',
    [
      ...head,
      {
        k: 'draw',
        grow: true,
        top: CHART_GAP,
        vw: width,
        vh: height,
        stretch: true,
        shapes,
      },
      ...(frame.footer && chart.range
        ? [
            group(
              'row',
              [
                soft(chart.range, 10, { grow: true }),
                ...(frame.extent && only?.extent
                  ? [soft(only.extent, 10, { align: 'end', left: 6 })]
                  : []),
              ],
              { center: true, h: CHART_FOOTER_HEIGHT }
            ),
          ]
        : []),
    ],
    { tall: true, link: ownLink(layout, chart.link) }
  );
}

function partBody(
  layout: WidgetLayout,
  box: PreviewLayout,
  isSection: boolean,
  hasActions: boolean,
  context: Context
): WidgetNode {
  if (layout.style === 'chart') {
    return chartBody(layout, box, isSection, hasActions, context);
  }
  // Rings tell their numbers apart by color; the others share the widget's.
  const rotation =
    layout.style === 'rings'
      ? widgetMetricAccents(layout.accent, layout.metrics)
      : layout.metrics.map((m) => m.accent ?? layout.accent);
  const items = layout.metrics.map((m, i) =>
    buildItem(m, rotation[i] ?? layout.accent, layout, context)
  );
  switch (layout.style) {
    case 'ring':
      return ringBody(items, box);
    case 'rings':
      return ringsBody(items, layout, box, isSection);
    case 'bars':
      return barsBody(items, box);
    case 'grid':
      return gridBody(items, layout, box, isSection);
    case 'value':
      return valueBody(items, layout, context);
    default:
      return listBody(items, box);
  }
}

function buildSizePlan(
  saved: WidgetLayout,
  family: WidgetFamily,
  snapshot: WidgetDataSnapshot | null,
  colors: WidgetAccentColors,
  t: TFunction
): AndroidWidgetSizePlan {
  // Android has no StandBy, and a small widget there keeps its name.
  const layout = normalizeWidgetLayout({
    ...saved,
    family,
    standByFriendly: false,
  });
  const context: Context = { snapshot, colors, t };
  const draft = draftFromLayout(layout);
  const box = previewLayout(draft);
  const ink = widgetInk(layout.background);
  const parts = widgetDrawnParts(layout);
  const sections = layout.style === 'mixed' ? (layout.sections ?? []) : [];

  const bodies = parts.map((part, i) => {
    const section = sections[i];
    return partBody(
      part,
      section ? previewSectionLayout(draft, section, box) : box,
      section !== undefined,
      (layout.actions?.length ?? 0) > 0,
      context
    );
  });
  const [only] = bodies;
  const content =
    bodies.length === 1 && only
      ? only
      : group(
          layout.family === 'medium' ? 'row' : 'col',
          // Parts share the room equally, whatever each one holds.
          bodies.map((body, i) =>
            group('box', [body], {
              grow: true,
              tall: true,
              ...(i === 0
                ? {}
                : layout.family === 'medium'
                  ? { left: PREVIEW_SECTION_GAP }
                  : { top: PREVIEW_SECTION_GAP }),
            })
          ),
          { tall: true, center: true }
        );

  const firstMetric = layout.metrics[0]?.metric;
  const size = WIDGET_PREVIEW_SIZES[layout.family];
  const accent = widgetColorValue(layout.accent, colors);
  return {
    w: size.width,
    h: size.height,
    padding: box.padding,
    ...(ink
      ? {
          background: {
            from: androidWidgetColor(ink.from),
            to: androidWidgetColor(ink.to),
            ink: androidWidgetColor(ink.primary),
            soft: androidWidgetColor(ink.primary, 0.65),
          },
        }
      : {}),
    ...(layout.family === 'small'
      ? {
          link:
            layout.style === 'chart'
              ? snapshot?.charts?.[layout.id]?.link
              : firstMetric && snapshot?.links?.[firstMetric],
        }
      : {}),
    body: group('col', [
      ...(box.hasTitle ? [soft(layout.name, 12, { bold: true, h: 18 })] : []),
      group('box', [content], { grow: true }),
    ]),
    actions: layout.actions ?? [],
    actionsBeside: layout.family === 'medium',
    actionLabels: layout.family !== 'small',
    actionColor: androidWidgetColor(accent),
  };
}

export function buildAndroidWidgetPlan(
  layout: WidgetLayout,
  snapshot: WidgetDataSnapshot | null,
  colors: WidgetAccentColors,
  t: TFunction
): AndroidWidgetPlan {
  const size = (family: WidgetFamily) =>
    buildSizePlan(layout, family, snapshot, colors, t);
  return {
    id: layout.id,
    name: layout.name,
    sizes: {
      small: size('small'),
      medium: size('medium'),
      large: size('large'),
    },
  };
}

/** Lock Screen layouts are left out: Android has nowhere to put them. */
export function buildAndroidWidgetPlans(
  layouts: readonly WidgetLayout[],
  snapshot: WidgetDataSnapshot | null,
  colors: WidgetAccentColors,
  t: TFunction
): AndroidWidgetPlans {
  return {
    date: snapshot?.date ?? '',
    plans: layouts
      .filter((layout) => !layout.family.startsWith('lock'))
      .map((layout) => buildAndroidWidgetPlan(layout, snapshot, colors, t)),
  };
}
