import type {
  CustomReportChartType,
  WidgetChartPoint,
} from '@workspace/shared';

/**
 * SVG paths for the chart style in the editor's preview. `CustomChartLine` and
 * `CustomChartBars` in customWidget.swift draw the same shapes on the widget.
 */

export interface SampleChartSeries {
  color: string | undefined;
  type: CustomReportChartType;
  trend: boolean;
  goal: boolean;
  points: readonly WidgetChartPoint[];
}

const SAMPLE_COUNT = 10;
const DOT_RADIUS = 2.5;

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
  fill?: string;
}

const n = (value: number): string => value.toFixed(1);

/** The paths of one series inside a `width` by `height` plot, y growing upwards. */
export function widgetChartPaths(
  type: CustomReportChartType,
  points: readonly WidgetChartPoint[],
  width: number,
  height: number,
  baseline = 0
): WidgetChartPaths {
  if (points.length === 0) return {};
  // Bars keep half a bar clear of each edge.
  const slot = width / points.length;
  const inset = type === 'bar' ? slot / 2 : DOT_RADIUS;
  const at = points.map(([x, y]) => ({
    x: inset + x * (width - inset * 2),
    y: (1 - y) * height,
  }));
  const zero = (1 - baseline) * height;

  if (type === 'bar') {
    const half = slot * 0.32;
    return {
      fill: at
        .map(
          ({ x, y }) =>
            `M${n(x - half)} ${n(zero)} V${n(y)} H${n(x + half)} V${n(zero)} Z`
        )
        .join(' '),
    };
  }
  if (type === 'scatter') {
    return {
      fill: at
        .map(
          ({ x, y }) =>
            `M${n(x - DOT_RADIUS)} ${n(y)} a${DOT_RADIUS} ${DOT_RADIUS} 0 1 0 ${DOT_RADIUS * 2} 0 a${DOT_RADIUS} ${DOT_RADIUS} 0 1 0 ${-DOT_RADIUS * 2} 0`
        )
        .join(' '),
    };
  }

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
  const first = at[0];
  const last = at[at.length - 1];
  if (type !== 'area' || !first || !last) return { line };
  return {
    line,
    fill: `${line} L${n(last.x)} ${n(zero)} L${n(first.x)} ${n(zero)} Z`,
  };
}
