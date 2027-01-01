import {
  normalizeWidgetLayout,
  widgetDrawnParts,
  type CustomReportResponse,
  type WidgetLayoutInput,
  type WidgetMetricKey,
} from '@workspace/shared';

import {
  buildWidgetChange,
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

  it('writes the newest value in two parts, the days, and the lowest and highest', () => {
    const chart = buildWidgetChart(
      layout({ metrics: [{ metric: 'protein' }] }),
      [],
      {
        metrics: {
          protein: { '2026-12-26': 90, '2026-12-27': 140, [TODAY]: 120 },
        },
      },
      context({
        t: ((
          _key: string,
          { defaultValue, ...values }: Record<string, string>
        ) =>
          defaultValue!.replace(/{{(\w+)}}/g, (_, name: string) =>
            String(values[name])
          )) as never,
      })
    );
    expect(chart?.range).toBe('7 days');
    expect(chart?.series[0]).toMatchObject({
      latest: '120 g',
      figure: { text: '120', unitText: 'g' },
      extent: 'Low 90 · High 140',
    });
  });

  it('says nothing about lowest and highest when there is one value', () => {
    const chart = buildWidgetChart(
      layout(),
      [],
      { metrics: { steps: { [TODAY]: 5000 } } },
      context()
    );
    expect(chart?.series[0]?.extent).toBeUndefined();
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

describe('the goal line', () => {
  const steps = { metrics: { steps: { '2026-12-27': 4000, [TODAY]: 5000 } } };

  it('puts the goal on the scale of its own number', () => {
    const chart = buildWidgetChart(
      layout({ chart: { days: 7, type: 'bar', goal: true } }),
      [],
      steps,
      context({ goals: { steps: 10000 } })
    );
    const series = chart?.series[0];
    // Twice today's bar, measured from zero.
    expect(series?.goal).toBeCloseTo((series?.points[1]?.[1] ?? 0) * 2, 2);
  });

  it('is left out when it is off, or the number has no goal', () => {
    const off = buildWidgetChart(
      layout(),
      [],
      steps,
      context({ goals: { steps: 10000 } })
    );
    const none = buildWidgetChart(
      layout({ chart: { days: 7, type: 'bar', goal: true } }),
      [],
      steps,
      context({ goals: { steps: 0 } })
    );
    expect(off?.series[0]?.goal).toBeUndefined();
    expect(none?.series[0]?.goal).toBeUndefined();
  });

  it('converts a water goal to the unit the chart is drawn in', () => {
    const chart = buildWidgetChart(
      layout({
        metrics: [{ metric: 'water' }],
        chart: { days: 7, type: 'bar', goal: true },
      }),
      [],
      { metrics: { water: { [TODAY]: 1000 } } },
      context({ waterUnit: 'liter', goals: { water: 2000 } })
    );
    const series = chart?.series[0];
    expect(series?.goal).toBeCloseTo((series?.points[0]?.[1] ?? 0) * 2, 2);
  });

  it('is not drawn against the weeks of a saved report', () => {
    const series = [
      {
        id: 's',
        label: 'Steps',
        source: { kind: 'metric', metric: 'steps' },
        axis: 'left',
        chart: 'bar',
        color: 0,
        smoothing: 'none',
      },
    ];
    const goalOf = (bucket: string) =>
      buildWidgetChart(
        layout({
          chart: { days: 7, type: 'bar', goal: true, reportId: REPORT },
        }),
        [report(series, bucket)],
        steps,
        context({ goals: { steps: 10000 } })
      )?.series[0]?.goal;
    expect(goalOf('day')).toBeGreaterThan(0);
    expect(goalOf('week')).toBeUndefined();
  });
});

describe('buildWidgetChange', () => {
  it('compares the newest weight with the one a week before, in the shown unit', () => {
    const data = {
      metrics: { weight: { '2026-12-19': 81, '2026-12-27': 80 } },
    };
    expect(buildWidgetChange('weight', 'week', data, context())).toEqual({
      direction: 'down',
      text: '2.2',
      unitText: 'lbs',
    });
  });

  it('says nothing from one old weigh-in', () => {
    const data = { metrics: { weight: { '2026-12-10': 81 } } };
    expect(buildWidgetChange('weight', 'week', data, context())).toBeNull();
  });

  it('compares averages of full days and leaves today out', () => {
    const days = (from: number, value: number) =>
      Object.fromEntries([0, 1, 2].map((i) => [`2026-12-${from + i}`, value]));
    const data = {
      metrics: {
        steps: { ...days(15, 4000), ...days(22, 5000), [TODAY]: 90 },
      },
    };
    expect(buildWidgetChange('steps', 'week', data, context())).toEqual({
      direction: 'up',
      text: '1,000',
      unitText: '',
    });
  });

  it('needs three days on each side, and a number with a history', () => {
    const data = {
      metrics: { steps: { '2026-12-15': 1, '2026-12-26': 2, '2026-12-27': 3 } },
    };
    expect(buildWidgetChange('steps', 'week', data, context())).toBeNull();
    expect(
      buildWidgetChange('calories_remaining', 'week', data, context())
    ).toBeNull();
  });
});

describe('a measure in seconds', () => {
  const METRIC: WidgetMetricKey = `report:category:${CATEGORY}`;
  const predictions = (days: Record<string, number>, unit = 'seconds') => ({
    metrics: {},
    categories: { [CATEGORY]: { unit, days } },
  });
  const chartOf = (days: Record<string, number>, unit?: string) =>
    buildWidgetChart(
      layout({ metrics: [{ metric: METRIC }] }),
      [],
      predictions(days, unit),
      context()
    )?.series[0];

  it.each([
    [1661, '27:41'],
    [12725, '3:32:05'],
  ])('writes %d seconds as %s', (seconds, text) => {
    const days = { [TODAY]: seconds };
    expect(
      buildWidgetReportValue(METRIC, predictions(days), context())
    ).toMatchObject({ text, unitText: '' });
    expect(chartOf(days)?.latest).toBe(text);
  });

  it('writes a change as a duration, and none as the same', () => {
    const change = (now: number) =>
      buildWidgetChange(
        METRIC,
        'week',
        predictions({ '2026-12-19': 1700, [TODAY]: now }),
        context()
      );
    expect(change(1661)).toEqual({
      direction: 'down',
      text: '0:39',
      unitText: '',
    });
    expect(change(1700)?.direction).toBe('same');
  });

  it('reads past a zero for the number and its change', () => {
    const data = predictions({
      '2026-12-19': 1700,
      '2026-12-27': 1661,
      [TODAY]: 0,
    });
    expect(buildWidgetReportValue(METRIC, data, context())?.text).toBe('27:41');
    expect(buildWidgetChange(METRIC, 'week', data, context())?.text).toBe(
      '0:39'
    );
  });

  it.each(['seconds', 'reps'])(
    'leaves zeros out of a chart in %s, its scale and its latest value',
    (unit) => {
      const readings = { '2026-12-22': 1700, '2026-12-27': 1661 };
      const withZeros = { ...readings, '2026-12-24': 0, [TODAY]: 0 };
      expect(chartOf(readings, unit)?.points).toHaveLength(2);
      expect(chartOf(withZeros, unit)).toEqual(chartOf(readings, unit));
    }
  );
});

describe('a training load chart', () => {
  const load = (days: Record<string, number>) =>
    buildWidgetChart(
      layout({ metrics: [{ metric: 'report:trainingLoad' }] }),
      [],
      { metrics: { trainingLoad: days } },
      context()
    )?.series[0];

  it('keeps rest days and says Rest when the latest day is one', () => {
    const series = load({ '2026-12-26': 80, '2026-12-27': 0 });
    expect(series?.points).toHaveLength(2);
    expect(series?.latest).toBe('Rest');
  });

  it('shows the points of a training day', () => {
    expect(load({ '2026-12-26': 0, '2026-12-27': 80 })?.latest).toBe(
      '80 points'
    );
  });
});

describe('a mixed widget', () => {
  it('reads and draws the chart of each part under its own id', () => {
    const mixed = layout({
      family: 'large',
      style: 'mixed',
      sections: [
        { style: 'value', metrics: [{ metric: 'weight' }] },
        {
          style: 'chart',
          metrics: [{ metric: 'steps' }],
          chart: { days: 90 },
        },
      ],
    });
    const parts = widgetDrawnParts(mixed);
    expect(parts.map((p) => p.id)).toEqual(['w1:0', 'w1:1']);
    expect(widgetReportNeeds(parts, [])).toMatchObject({
      metrics: ['steps'],
      days: 90,
    });
    expect(
      buildWidgetChart(
        parts[1]!,
        [],
        { metrics: { steps: { [TODAY]: 5000 } } },
        context()
      )?.series
    ).toHaveLength(1);
  });

  it('reads far enough back for a comparison', () => {
    const compared = layout({ style: 'grid', change: 'month' });
    expect(widgetReportNeeds([compared], []).days).toBe(61);
  });
});
