import {
  normalizeWidgetLayout,
  type CustomReportResponse,
  type WidgetLayoutInput,
  type WidgetMetricKey,
} from '@workspace/shared';

import {
  buildWidgetChart,
  buildWidgetReportValue,
  widgetReportNeeds,
  type WidgetReportContext,
} from '../../src/services/widgetReportData';

const TODAY = '2026-12-28';
const CATEGORY = '11111111-1111-4111-8111-111111111111';
const REPORT = '22222222-2222-4222-8222-222222222222';

const context = (
  overrides: Partial<WidgetReportContext> = {}
): WidgetReportContext => ({
  today: TODAY,
  units: { energyUnit: 'kcal', weightUnit: 'lbs' },
  firstDayOfWeek: 0,
  labelOf: (metric: WidgetMetricKey, name?: string) => name ?? metric,
  t: ((_key: string, options: { defaultValue: string }) =>
    options.defaultValue) as never,
  ...overrides,
});

const layout = (overrides: Partial<WidgetLayoutInput> = {}) =>
  normalizeWidgetLayout({
    id: 'w1',
    name: 'W',
    family: 'medium',
    style: 'chart',
    metrics: [{ metric: 'steps' }],
    accent: 'green',
    chart: { days: 7, type: 'line' },
    ...overrides,
  });

const report = (series: object[], bucket = 'day'): CustomReportResponse =>
  ({
    id: REPORT,
    name: 'Mine',
    config: { version: 1, bucket, series },
    created_at: '',
    updated_at: '',
  }) as CustomReportResponse;

describe('widgetReportNeeds', () => {
  it('needs nothing for a widget of built-in numbers', () => {
    const plain = layout({ style: 'grid' });
    expect(widgetReportNeeds([plain], [])).toEqual({
      metrics: [],
      categories: [],
      days: 0,
    });
  });

  it('reads one day for a daily number and a month for a standing measure', () => {
    const fiber = layout({
      style: 'grid',
      metrics: [{ metric: 'report:fiber' }],
    });
    const waist = layout({
      style: 'grid',
      metrics: [{ metric: `report:category:${CATEGORY}` }],
    });
    expect(widgetReportNeeds([fiber], []).days).toBe(1);
    expect(widgetReportNeeds([fiber, waist], [])).toEqual({
      metrics: ['fiber'],
      categories: [CATEGORY],
      days: 30,
    });
  });

  it('reads what a saved report uses, formulas included', () => {
    const saved = report([
      {
        id: 'ratio',
        label: 'Ratio',
        source: { kind: 'formula', expression: 'protein / weight' },
        axis: 'left',
        chart: 'line',
        color: 0,
        smoothing: 'none',
      },
    ]);
    const chart = layout({
      chart: { days: 90, type: 'line', reportId: REPORT },
    });
    expect(widgetReportNeeds([chart], [saved])).toEqual({
      metrics: ['protein', 'weight'],
      categories: [],
      days: 90,
    });
  });
});

describe('buildWidgetReportValue', () => {
  it('writes out the figure and its unit', () => {
    const value = buildWidgetReportValue(
      'report:fiber',
      { metrics: { fiber: { [TODAY]: 21.44 } } },
      context()
    );
    expect(value).toMatchObject({ unit: 'text', text: '21.4', unitText: 'g' });
  });

  it("does not show yesterday's intake as today's", () => {
    const data = { metrics: { fiber: { '2026-12-27': 30 } } };
    expect(buildWidgetReportValue('report:fiber', data, context())).toBeNull();
  });

  it('shows the newest standing measure, in the weight unit, within a month', () => {
    const recent = { metrics: { muscleMass: { '2026-12-20': 45.359237 } } };
    expect(
      buildWidgetReportValue('report:muscleMass', recent, context())
    ).toMatchObject({ text: '100', unitText: 'lbs' });
    const old = { metrics: { muscleMass: { '2026-11-01': 45 } } };
    expect(
      buildWidgetReportValue('report:muscleMass', old, context())
    ).toBeNull();
  });

  it("uses the category's own unit", () => {
    const data = {
      metrics: {},
      categories: { [CATEGORY]: { unit: 'reps', days: { [TODAY]: 12 } } },
    };
    expect(
      buildWidgetReportValue(`report:category:${CATEGORY}`, data, context())
    ).toMatchObject({ text: '12', unitText: 'reps' });
  });

  it('shows a bedtime as a clock and a score without a unit', () => {
    const data = {
      metrics: { bedtime: { [TODAY]: 330 }, sleepScore: { [TODAY]: 82 } },
    };
    expect(
      buildWidgetReportValue('report:bedtime', data, context())
    ).toMatchObject({ text: '23:30', unitText: '' });
    expect(
      buildWidgetReportValue('report:sleepScore', data, context())
    ).toMatchObject({ text: '82', unitText: '' });
  });
});

describe('buildWidgetChart', () => {
  it('places points across the whole window and keeps them on the plot', () => {
    const chart = buildWidgetChart(
      layout(),
      [],
      {
        metrics: {
          steps: { '2026-12-22': 1000, '2026-12-25': 9000, [TODAY]: 5000 },
        },
      },
      context()
    );
    const series = chart?.series[0];
    expect(series?.points.map(([x]) => x)).toEqual([0, 0.5, 1]);
    for (const [, y] of series?.points ?? []) {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(1);
    }
    expect(series).toMatchObject({ color: 'green', latest: '5,000' });
  });

  it('leaves out days before its own window, even when another widget read them', () => {
    const chart = buildWidgetChart(
      layout(),
      [],
      { metrics: { steps: { '2026-12-01': 1000, [TODAY]: 5000 } } },
      context()
    );
    expect(chart?.series[0]?.points).toHaveLength(1);
  });

  it('starts bars at zero and gives each unit its own scale', () => {
    const chart = buildWidgetChart(
      layout({
        metrics: [{ metric: 'steps' }, { metric: 'protein', accent: 'pink' }],
        chart: { days: 7, type: 'bar' },
      }),
      [],
      {
        metrics: {
          steps: { '2026-12-27': 5000, [TODAY]: 10000 },
          protein: { '2026-12-27': 50, [TODAY]: 100 },
        },
      },
      context()
    );
    const [steps, protein] = chart?.series ?? [];
    expect(steps?.baseline).toBe(0);
    expect(protein?.points).toEqual(steps?.points);
    expect(protein?.color).toBe('pink');
  });

  it("draws water in the account's unit", () => {
    const chart = buildWidgetChart(
      layout({ metrics: [{ metric: 'water' }] }),
      [],
      { metrics: { water: { [TODAY]: 1500 } } },
      context({ waterUnit: 'liter' })
    );
    expect(chart?.series[0]?.latest).toBe('1.5 L');
  });

  it("draws a saved report with its own series, formulas, colors and trend's two ends", () => {
    const saved = report([
      {
        id: 'ratio',
        label: 'Protein per lb',
        source: { kind: 'formula', expression: 'protein / weight' },
        axis: 'left',
        chart: 'area',
        color: 1,
        smoothing: 'none',
        trend: true,
      },
    ]);
    const chart = buildWidgetChart(
      layout({ chart: { days: 7, type: 'bar', reportId: REPORT } }),
      [saved],
      {
        metrics: {
          protein: { '2026-12-26': 100, '2026-12-27': 110, [TODAY]: 120 },
          weight: { '2026-12-26': 80, '2026-12-27': 80, [TODAY]: 80 },
        },
      },
      context()
    );
    expect(chart?.link).toBe('reports/custom');
    expect(chart?.series[0]).toMatchObject({
      label: 'Protein per lb',
      type: 'area',
      color: '#f97316',
      latest: '0.7',
    });
    expect(chart?.series[0]?.trend).toHaveLength(2);
  });

  it('is null for a report that was deleted, and for other styles', () => {
    const gone = layout({ chart: { days: 7, type: 'line', reportId: REPORT } });
    expect(buildWidgetChart(gone, [], { metrics: {} }, context())).toBeNull();
    const grid = layout({ style: 'grid' });
    expect(buildWidgetChart(grid, [], { metrics: {} }, context())).toBeNull();
  });
});
