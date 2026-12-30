import type {
  CustomReportChartType,
  WidgetChartPoint,
} from '@workspace/shared';

/**
 * SVG paths for the chart style in the editor's preview and on Android.
 * `CustomChartSeriesView` in customWidget.swift draws the same shapes on iOS.
 */

export interface SampleChartSeries {
  color: string | undefined;
  type: CustomReportChartType;
  trend: boolean;
  goal: boolean;
  points: readonly WidgetChartPoint[];
}

const SAMPLE_COUNT = 10;
const SCATTER_RADIUS = 2.5;
/** The dot on the newest reading; the plot keeps this much clear of its edges. */
export const CHART_DOT_RADIUS = 3.5;
const BAR_CORNER = 3;
/** The bars before the newest one are fainter. */
export const CHART_BAR_ALPHA = 0.45;

/** How strong the fill under a line is at its top; it fades out below. */
export function chartFillAlpha(type: CustomReportChartType): number {
  return type === 'area' ? 0.4 : 0.22;
}

/** Made-up points for the preview, a different gentle wave for each series. */
export function sampleWidgetPoints(index: number): WidgetChartPoint[] {
  return Array.from({ length: SAMPLE_COUNT }, (_, i): WidgetChartPoint => {
    const x = i / (SAMPLE_COUNT - 1);
    const wave = Math.sin(i * 1.3 + index * 2) * 0.18;
    return [x, Math.min(0.95, Math.max(0.1, 0.4 + x * 0.25 + wave))];
  });
}

export interface WidgetChartPaths {
  line?: string;
  /** Closed shapes: dots, the bars before the newest, or the area under a line. */
  fill?: string;
  /** The newest bar, drawn in full color. */
  latestBar?: string;
  /** Where the newest reading of a line is. */
  dot?: { x: number; y: number };
}

const n = (value: number): string => value.toFixed(1);

/** A day on the 0 to 1 window as a place along a line's plot. */
export function widgetChartX(value: number, width: number): number {
  return CHART_DOT_RADIUS + value * (width - CHART_DOT_RADIUS * 2);
}

/** A height on the 0 to 1 scale as a place in the plot. */
export function widgetChartY(value: number, height: number): number {
  return CHART_DOT_RADIUS + (1 - value) * (height - CHART_DOT_RADIUS * 2);
}

/**
 * The room one bar has, from the closest two, so a day without a value leaves
 * a gap instead of letting its neighbours overlap. At most a fifth of the plot,
 * so two readings far apart stay thin bars.
 */
function barSlot(points: readonly WidgetChartPoint[], width: number): number {
  const closest = Math.min(
    1,
    ...points
      .map(([x], i) => x - (points[i - 1]?.[0] ?? x))
      .filter((gap) => gap > 0)
  );
  return Math.min(width / (1 / closest + 1), width / 5);
}

/** A bar from the zero line, rounded at the end away from it. */
function barPath(x: number, half: number, zero: number, y: number): string {
  const r = Math.min(BAR_CORNER, half, Math.abs(zero - y));
  const inner = y <= zero ? y + r : y - r;
  return (
    `M${n(x - half)} ${n(zero)} V${n(inner)} ` +
    `Q${n(x - half)} ${n(y)} ${n(x - half + r)} ${n(y)} H${n(x + half - r)} ` +
    `Q${n(x + half)} ${n(y)} ${n(x + half)} ${n(inner)} V${n(zero)} Z`
  );
}

/**
 * The paths of one series inside a `width` by `height` plot, y growing upwards.
 * An area is always filled; `filled` also fills under a line.
 */
export function widgetChartPaths(
  type: CustomReportChartType,
  points: readonly WidgetChartPoint[],
  width: number,
  height: number,
  { baseline = 0, filled = false }: { baseline?: number; filled?: boolean } = {}
): WidgetChartPaths {
  if (points.length === 0) return {};
  // Bars keep half a bar clear of each edge.
  const slot = barSlot(points, width);
  const at = points.map(([x, y]) => ({
    x: type === 'bar' ? slot / 2 + x * (width - slot) : widgetChartX(x, width),
    y: widgetChartY(y, height),
  }));
  const zero = widgetChartY(baseline, height);

  if (type === 'bar') {
    const bars = at.map(({ x, y }) => barPath(x, slot * 0.32, zero, y));
    const latestBar = bars.pop();
    return { latestBar, ...(bars.length > 0 ? { fill: bars.join(' ') } : {}) };
  }
  if (type === 'scatter') {
    return {
      fill: at
        .map(
          ({ x, y }) =>
            `M${n(x - SCATTER_RADIUS)} ${n(y)} a${SCATTER_RADIUS} ${SCATTER_RADIUS} 0 1 0 ${SCATTER_RADIUS * 2} 0 a${SCATTER_RADIUS} ${SCATTER_RADIUS} 0 1 0 ${-SCATTER_RADIUS * 2} 0`
        )
        .join(' '),
    };
  }

  const first = at[0];
  const dot = at[at.length - 1];
  // One reading is only its dot.
  if (!first || !dot || at.length === 1) return { dot };
  const line = at
    .map(({ x, y }, i) => {
      const before = at[i - 1];
      if (!before) return `M${n(x)} ${n(y)}`;
      if (type === 'step') return `H${n(x)} V${n(y)}`;
      if (type === 'line') return `L${n(x)} ${n(y)}`;
      const mid = (before.x + x) / 2;
      return `C${n(mid)} ${n(before.y)} ${n(mid)} ${n(y)} ${n(x)} ${n(y)}`;
    })
    .join(' ');
  if (type !== 'area' && !filled) return { line, dot };
  return {
    line,
    dot,
    fill: `${line} L${n(dot.x)} ${n(zero)} L${n(first.x)} ${n(zero)} Z`,
  };
}
