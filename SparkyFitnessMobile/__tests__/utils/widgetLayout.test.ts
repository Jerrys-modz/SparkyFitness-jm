import {
  MAX_WIDGET_LAYOUTS,
  WIDGET_FAMILY_MAX_METRICS,
  defaultStyleForFamily,
  isWidgetMetricKey,
  normalizeWidgetLayout,
  parseStoredWidgetLayouts,
  widgetMaxMetrics,
  widgetRingAccents,
  type WidgetLayoutInput,
} from '@workspace/shared';

const base: WidgetLayoutInput = {
  id: 'a',
  name: 'Morning',
  family: 'medium',
  style: 'grid',
  metrics: [{ metric: 'protein' }, { metric: 'carbs' }],
};

describe('normalizeWidgetLayout', () => {
  it('fills defaults', () => {
    const layout = normalizeWidgetLayout(base);
    expect(layout.accent).toBe('blue');
    expect(layout.showTitle).toBe(true);
    expect(layout.standByFriendly).toBe(false);
    expect(layout.version).toBe(1);
  });

  it('falls back to the family default when the style does not fit', () => {
    const layout = normalizeWidgetLayout({
      ...base,
      family: 'lockInline',
      style: 'grid',
    });
    expect(layout.style).toBe(defaultStyleForFamily('lockInline'));
    expect(layout.style).toBe('value');
  });

  it('drops repeated metrics and keeps the first', () => {
    const layout = normalizeWidgetLayout({
      ...base,
      metrics: [
        { metric: 'water', label: 'Drinks' },
        { metric: 'water' },
        { metric: 'steps' },
      ],
    });
    expect(layout.metrics).toEqual([
      { metric: 'water', label: 'Drinks' },
      { metric: 'steps' },
    ]);
  });

  it('cuts the metric list to what the family fits', () => {
    const layout = normalizeWidgetLayout({
      ...base,
      family: 'small',
      style: 'ring',
      metrics: [
        { metric: 'protein' },
        { metric: 'carbs' },
        { metric: 'fat' },
        { metric: 'water' },
      ],
    });
    expect(layout.metrics).toHaveLength(WIDGET_FAMILY_MAX_METRICS.small);
    expect(layout.metrics.map((m) => m.metric)).toEqual(['protein', 'carbs']);
  });

  it('rejects an empty metric list and an overlong name', () => {
    expect(() => normalizeWidgetLayout({ ...base, metrics: [] })).toThrow();
    expect(() =>
      normalizeWidgetLayout({ ...base, name: 'x'.repeat(41) })
    ).toThrow();
  });
});

describe('parseStoredWidgetLayouts', () => {
  it('returns nothing for a non-array', () => {
    expect(parseStoredWidgetLayouts(null)).toEqual([]);
    expect(parseStoredWidgetLayouts({})).toEqual([]);
  });

  it('skips entries it cannot read, such as an unknown metric', () => {
    const layouts = parseStoredWidgetLayouts([
      base,
      { ...base, id: 'b', metrics: [{ metric: 'from_the_future' }] },
      'junk',
    ]);
    expect(layouts.map((l) => l.id)).toEqual(['a']);
  });

  it('caps the list', () => {
    const many = Array.from({ length: MAX_WIDGET_LAYOUTS + 5 }, (_, i) => ({
      ...base,
      id: `id-${i}`,
    }));
    expect(parseStoredWidgetLayouts(many)).toHaveLength(MAX_WIDGET_LAYOUTS);
  });
});

describe('rings style', () => {
  it('is offered on the home screen sizes only', () => {
    for (const family of ['small', 'medium', 'large'] as const) {
      expect(
        normalizeWidgetLayout({ ...base, family, style: 'rings' }).style
      ).toBe('rings');
    }
    expect(
      normalizeWidgetLayout({
        ...base,
        family: 'lockCircular',
        style: 'rings',
      }).style
    ).toBe('ring');
  });

  it('shows more numbers on a small widget than the other styles', () => {
    expect(widgetMaxMetrics('small', 'rings')).toBe(3);
    expect(widgetMaxMetrics('small', 'ring')).toBe(2);
    const layout = normalizeWidgetLayout({
      ...base,
      family: 'small',
      style: 'rings',
      metrics: [
        { metric: 'protein' },
        { metric: 'carbs' },
        { metric: 'fat' },
        { metric: 'water' },
      ],
    });
    expect(layout.metrics.map((m) => m.metric)).toEqual([
      'protein',
      'carbs',
      'fat',
    ]);
  });

  it('caps a large widget at four rings', () => {
    expect(widgetMaxMetrics('large', 'rings')).toBe(4);
    expect(widgetMaxMetrics('large', 'list')).toBe(8);
  });

  it('gives each ring its own color, starting at the accent', () => {
    expect(widgetRingAccents('red', 3)).toEqual(['red', 'purple', 'teal']);
    expect(widgetRingAccents('gray', 2)).toEqual(['gray', 'blue']);
  });
});

describe('custom report numbers', () => {
  const base = {
    id: 'a',
    name: 'A',
    family: 'medium' as const,
    style: 'grid' as const,
  };

  it('accepts report metrics and own measurements, and refuses anything else', () => {
    const own = 'report:category:11111111-1111-4111-8111-111111111111';
    expect(isWidgetMetricKey('report:fiber')).toBe(true);
    expect(isWidgetMetricKey(own)).toBe(true);
    for (const bad of [
      'report:nope',
      'report:meditated',
      'fiber',
      'report:',
      3,
    ]) {
      expect(isWidgetMetricKey(bad)).toBe(false);
    }
  });

  it('still reads a layout saved before charts existed', () => {
    const [old] = parseStoredWidgetLayouts([
      { ...base, metrics: [{ metric: 'protein' }] },
    ]);
    expect(old?.metrics).toEqual([{ metric: 'protein' }]);
    expect(old?.chart).toBeUndefined();
  });

  it('gives a chart a number it can draw when none has a history', () => {
    const chart = normalizeWidgetLayout({
      ...base,
      style: 'chart',
      metrics: [{ metric: 'fasting_elapsed' }],
    });
    expect(chart.metrics).toEqual([{ metric: 'calories_eaten' }]);
  });

  it('keeps the numbers of a widget that draws a saved report', () => {
    const chart = normalizeWidgetLayout({
      ...base,
      style: 'chart',
      metrics: [{ metric: 'fasting_elapsed' }],
      chart: { reportId: '11111111-1111-4111-8111-111111111111' },
    });
    expect(chart.metrics).toEqual([{ metric: 'fasting_elapsed' }]);
  });
});
