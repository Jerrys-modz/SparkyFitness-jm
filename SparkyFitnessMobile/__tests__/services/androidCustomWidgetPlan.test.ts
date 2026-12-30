import {
  normalizeWidgetLayout,
  WIDGET_FAMILY_MAX_METRICS,
  WIDGET_FAMILY_STYLES,
  type WidgetDataSnapshot,
  type WidgetLayoutInput,
} from '@workspace/shared';

import { WIDGET_TEMPLATES } from '../../src/constants/widgetBuilder';
import i18n from '../../src/localization/i18n';
import {
  ANDROID_WIDGET_MAX_CHILDREN,
  buildAndroidWidgetPlans,
  widgetFigure,
  type WidgetAccentColors,
  type WidgetNode,
} from '../../src/services/androidCustomWidgetPlan';

const colors: WidgetAccentColors = {
  blue: 'hsl(217, 80%, 52%)',
  green: '#2d9437',
  orange: undefined,
  red: undefined,
  purple: undefined,
  teal: undefined,
  pink: undefined,
  gray: undefined,
};

const snapshot: WidgetDataSnapshot = {
  date: '2026-12-30',
  lastUpdated: 1,
  energyUnit: 'kcal',
  metrics: {
    calories_remaining: { value: 820, unit: 'energy', progress: 0.59 },
    protein: { value: 92, unit: 'g', progress: 0.57 },
    carbs: { value: 140, unit: 'g', progress: 0.5 },
    fat: { value: 48, unit: 'g', progress: 0.62 },
    water: { value: 1400, unit: 'ml', progress: 0.7 },
    weight: { value: 172.4, unit: 'lb' },
    fasting_elapsed: { value: 1_798_000_000, unit: 'since' },
  },
  links: { protein: 'reports/nutrition' },
  changes: {
    'week:protein': { text: '12', unitText: 'g', direction: 'up' },
  },
};

const layout = (over: Partial<WidgetLayoutInput>) =>
  normalizeWidgetLayout({
    id: 'a',
    name: 'Mine',
    family: 'medium',
    style: 'list',
    metrics: [{ metric: 'protein' }],
    ...over,
  });

const plansOf = (
  layouts: ReturnType<typeof layout>[],
  data: WidgetDataSnapshot | null = snapshot
) => buildAndroidWidgetPlans(layouts, data, colors, i18n.t);

const nodesOf = (node: WidgetNode): WidgetNode[] => [
  node,
  ...('children' in node ? node.children.flatMap(nodesOf) : []),
];
const allNodes = (
  layouts: ReturnType<typeof layout>[],
  data?: WidgetDataSnapshot | null
) =>
  plansOf(layouts, data).plans.flatMap(({ sizes }) =>
    Object.values(sizes).flatMap(({ body }) => nodesOf(body))
  );

const every = [
  ...WIDGET_TEMPLATES.map((template) =>
    layout({
      ...template,
      id: template.key,
      metrics: template.metrics.map((metric) => ({ metric })),
    })
  ),
  ...(['small', 'medium', 'large'] as const).flatMap((family) =>
    WIDGET_FAMILY_STYLES[family].map((style) =>
      layout({
        id: `${family}-${style}`,
        family,
        style,
        change: 'week',
        metrics: (
          [
            'protein',
            'carbs',
            'fat',
            'water',
            'weight',
            'fasting_elapsed',
            'calories_remaining',
            'steps',
          ] as const
        )
          .slice(0, WIDGET_FAMILY_MAX_METRICS[family])
          .map((metric) => ({ metric })),
      })
    )
  ),
];

describe('buildAndroidWidgetPlans', () => {
  it('draws every template, size and style within what Glance can hold', () => {
    const nodes = allNodes(every);
    expect(nodes.length).toBeGreaterThan(100);
    for (const node of nodes) {
      if ('children' in node) {
        expect(node.children.length).toBeLessThanOrEqual(
          ANDROID_WIDGET_MAX_CHILDREN
        );
      }
      if (node.k !== 'draw') continue;
      for (const shape of node.shapes) {
        expect(shape.color).toMatch(/^#[0-9a-f]{8}$/);
        expect(shape.d).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });

  it('draws with no figures at all, before the Dashboard has loaded', () => {
    const texts = allNodes(every, null).filter((node) => node.k === 'text');
    expect(texts.some((node) => node.s === '–')).toBe(true);
    expect(plansOf(every, null).date).toBe('');
  });

  it('leaves out Lock Screen widgets, which Android has none of', () => {
    const lock = layout({
      id: 'lock',
      family: 'lockCircular',
      style: 'ring',
    });
    expect(plansOf([lock, layout({})]).plans.map(({ id }) => id)).toEqual([
      'a',
    ]);
  });

  it('writes the figure, its change and where a tap goes', () => {
    const { medium, small } = plansOf([layout({ change: 'week' })]).plans[0]!
      .sizes;
    const nodes = nodesOf(medium.body);
    expect(nodes).toContainEqual(
      expect.objectContaining({ k: 'text', s: '92 g', stale: '–' })
    );
    expect(nodes).toContainEqual(expect.objectContaining({ s: '▲ 12 g' }));
    expect(nodes.some((node) => node.link === 'reports/nutrition')).toBe(true);
    // A small widget is one tap target.
    expect(small.link).toBe('reports/nutrition');
    expect(nodesOf(small.body).some((node) => node.link)).toBe(false);
  });

  describe('a chart', () => {
    const series = (label: string) => ({
      label,
      color: 'green',
      type: 'line' as const,
      points: [
        [0, 0.2],
        [1, 0.8],
      ] as [number, number][],
      baseline: 0,
      latest: '120 g',
      figure: { text: '120', unitText: 'g' },
      extent: 'Low 90 · High 140',
    });
    const nodesFor = (labels: string[], family: 'small' | 'medium') => {
      const chart = layout({
        style: 'chart',
        metrics: labels.map((_, i) => ({
          metric: (['protein', 'carbs'] as const)[i]!,
        })),
      });
      const { sizes } = plansOf([chart], {
        ...snapshot,
        charts: {
          a: {
            days: 30,
            range: '30 days',
            link: '',
            series: labels.map(series),
          },
        },
      }).plans[0]!;
      return nodesOf(sizes[family].body);
    };
    const textsOf = (nodes: WidgetNode[]) =>
      nodes.flatMap((node) => (node.k === 'text' ? [node.s] : []));

    it('writes one number large, with the days and range under it', () => {
      const nodes = nodesFor(['Protein'], 'medium');
      expect(nodes).toContainEqual(
        expect.objectContaining({ s: '120', size: 22, bold: true })
      );
      expect(textsOf(nodes)).toEqual(
        expect.arrayContaining(['g', '30 days', 'Low 90 · High 140'])
      );
      expect(textsOf(nodesFor(['Protein'], 'small'))).not.toContain(
        'Low 90 · High 140'
      );
    });

    it('lists several numbers, and draws as many as the size fits', () => {
      const medium = nodesFor(['Protein', 'Carbs'], 'medium');
      expect(textsOf(medium).filter((s) => s === '120 g')).toHaveLength(2);
      const small = nodesFor(['Protein', 'Carbs'], 'small');
      expect(textsOf(small)).not.toContain('Carbs');
      expect(textsOf(small)).toContain('120');
    });
  });

  it('marks water as live, so a tap on a button shows at once', () => {
    const nodes = allNodes([
      layout({ style: 'list', metrics: [{ metric: 'water' }] }),
    ]);
    expect(nodes).toContainEqual(
      expect.objectContaining({ k: 'text', live: 'water', unit: 'ml' })
    );
  });

  it('starts the fasting clock from the running fast', () => {
    const nodes = allNodes([
      layout({ metrics: [{ metric: 'fasting_elapsed' }] }),
    ]);
    expect(nodes).toContainEqual(
      expect.objectContaining({ k: 'clock', start: 1_798_000_000 })
    );
  });

  it('writes weight in stones and pounds without a 14 lb rest', () => {
    expect(
      widgetFigure({ value: 139.96, unit: 'st_lb' }, 'kcal', i18n.t).text
    ).toBe('10st 0lb');
  });
});
