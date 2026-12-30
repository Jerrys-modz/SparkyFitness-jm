import { randomUUID } from 'node:crypto';
import { tool } from 'ai';
import { ZodError } from 'zod';
import {
  CUSTOM_REPORT_METRIC_KEYS,
  WIDGET_ACCENTS,
  WIDGET_ACTIONS,
  WIDGET_FAMILIES,
  WIDGET_FAMILY_MAX_ACTIONS,
  WIDGET_FAMILY_STYLES,
  WIDGET_METRICS,
  WIDGET_SECTION_STYLES,
  customReportSourceKey,
  defaultStyleForFamily,
  isCustomReportCategory,
  isWidgetReportSource,
  widgetMaxMetrics,
  widgetMaxSections,
  widgetMetricHistory,
  widgetReportMetric,
  widgetReportSourceKey,
  widgetSectionMaxMetrics,
  type WidgetLayout,
  type WidgetLayoutInput,
  type WidgetLayoutMetric,
  type WidgetMetricKey,
} from '@workspace/shared';
import { log } from '../../config/logging.js';
import { listCustomReports } from '../../models/customReportRepository.js';
import measurementRepository from '../../models/measurementRepository.js';
import {
  WidgetLayoutLimitError,
  createWidgetLayout,
  deleteWidgetLayout,
  getWidgetLayout,
  listWidgetLayouts,
  updateWidgetLayout,
} from '../../models/widgetLayoutRepository.js';
import { normalizeActionArgs } from './dates.js';
import { ERRORS, formatZodError } from './errors.js';
import { formatConfirmation, formatList } from './formatting.js';
import {
  WIDGET_LIMIT,
  WIDGET_TOOL_ACTIONS,
  manageWidgetsInput,
  manageWidgetsSchema,
  type ManageWidgetsInput,
  type WidgetToolFields,
} from './schemas/widgets.js';

const VALID_ACTIONS = [...WIDGET_TOOL_ACTIONS];

/** What a call may name that only this person has. */
interface OwnSources {
  /** The person's numeric measurements, by id. */
  categories: Map<string, string>;
  reports: Map<string, string>;
}

/** Something the call names does not exist; the message is for the model. */
class WidgetInputError extends Error {}

async function loadOwnSources(userId: string): Promise<OwnSources> {
  const categories: {
    id: string;
    name: string;
    display_name?: string | null;
    data_type?: string | null;
    measurement_type: string;
  }[] = await measurementRepository.getCustomCategories(userId);
  const reports = await listCustomReports(userId);
  return {
    categories: new Map(
      categories
        .filter(isCustomReportCategory)
        .map((c) => [c.id, (c.display_name || c.name).slice(0, 60)])
    ),
    reports: new Map(reports.map((report) => [report.id, report.name])),
  };
}

type ChartArgs = NonNullable<WidgetToolFields['chart']>;

function chartInput(
  chart: ChartArgs,
  current?: WidgetLayout['chart']
): WidgetLayoutInput['chart'] {
  const { reportId = current?.reportId, ...rest } = chart;
  // The saved chart is replaced whole; what the call leaves out stays.
  const { reportId: _stored, ...kept } = current ?? {};
  return {
    ...kept,
    ...rest,
    ...(reportId ? { reportId } : {}),
  } as WidgetLayoutInput['chart'];
}

const metricsInput = (metrics: NonNullable<WidgetToolFields['metrics']>) =>
  metrics as WidgetLayoutMetric[];

/** The stored widget (or a new one) with the call's fields put in. */
function applyFields(
  current: WidgetLayoutInput,
  fields: WidgetToolFields
): WidgetLayoutInput {
  const { buttons, change, background, chart, sections, metrics, ...plain } =
    fields;
  const next: WidgetLayoutInput = {
    ...current,
    ...(plain as Partial<WidgetLayoutInput>),
  };
  if (metrics) next.metrics = metricsInput(metrics);
  if (chart) {
    next.chart = chartInput(chart, current.chart as WidgetLayout['chart']);
  }
  if (sections) {
    next.sections = sections.map((section) => ({
      style: section.style,
      metrics: metricsInput(section.metrics),
      ...(section.chart ? { chart: chartInput(section.chart) } : {}),
    }));
  }
  if (buttons) next.actions = buttons;
  if (change === 'none') delete next.change;
  else if (change) next.change = change;
  if (background?.kind === 'none') delete next.background;
  else if (background) {
    next.background = background as WidgetLayoutInput['background'];
  }
  return next;
}

/** Every number and saved report a call names must be this person's. */
function checkSources(fields: WidgetToolFields, own: OwnSources): void {
  const parts = [fields, ...(fields.sections ?? [])];
  for (const { metrics, chart } of parts) {
    for (const { metric } of metrics ?? []) {
      const known =
        (WIDGET_METRICS as readonly string[]).includes(metric) ||
        (metric.startsWith('report:') &&
          isWidgetReportSource(metric.slice('report:'.length)));
      const categoryId = metric.startsWith('report:category:')
        ? metric.slice('report:category:'.length)
        : null;
      if (!known || (categoryId !== null && !own.categories.has(categoryId))) {
        throw new WidgetInputError(
          `Unknown number "${metric}". Use one from get_widget_options.`
        );
      }
    }
    if (chart?.reportId && !own.reports.has(chart.reportId)) {
      throw new WidgetInputError(
        `No saved custom report with ID "${chart.reportId}". Use one from get_widget_options.`
      );
    }
  }
}

/** Own measurements carry their name; the app names the rest in its own language. */
function withNames(layout: WidgetLayoutInput, own: OwnSources) {
  const named = (metrics: readonly WidgetLayoutMetric[]) =>
    metrics.map((m) => {
      const key = widgetReportSourceKey(m.metric as WidgetMetricKey);
      const name = key?.startsWith('category:')
        ? own.categories.get(key.slice('category:'.length))
        : undefined;
      return name ? { ...m, name } : m;
    });
  return {
    ...layout,
    metrics: named(layout.metrics as WidgetLayoutMetric[]),
    ...(layout.sections
      ? {
          sections: layout.sections.map((section) => ({
            ...section,
            metrics: named(section.metrics as WidgetLayoutMetric[]),
          })),
        }
      : {}),
  };
}

const needsSources = ({ metrics, chart, sections }: WidgetToolFields) =>
  [{ metrics, chart }, ...(sections ?? [])].some(
    (part) =>
      part.chart?.reportId ||
      part.metrics?.some(({ metric }) => metric.startsWith('report:category:'))
  );

const NO_SOURCES: OwnSources = { categories: new Map(), reports: new Map() };

/** What was asked for and did not fit, so the model can say so or pick another size. */
function fitNotes(fields: WidgetToolFields, saved: WidgetLayout): string[] {
  const notes: string[] = [];
  const size = saved.family;
  if (fields.style && fields.style !== saved.style) {
    notes.push(
      `The ${fields.style} style is not available on ${size}, so it uses ${saved.style}. ${size} offers: ${WIDGET_FAMILY_STYLES[size].join(', ')}.`
    );
  }
  const missing = (
    asked: readonly { metric: string }[],
    kept: readonly { metric: string }[]
  ) =>
    [...new Set(asked.map((m) => m.metric))].filter(
      (metric) => !kept.some((m) => m.metric === metric)
    );
  const mixed = saved.style === 'mixed';
  if (fields.metrics && mixed) {
    notes.push(
      'This is a mixed widget, so its numbers come from sections and metrics was ignored. Send sections instead.'
    );
  } else if (fields.metrics) {
    const left = missing(fields.metrics, saved.metrics);
    if (left.length > 0 && !saved.chart?.reportId) {
      notes.push(
        `Left out: ${left.join(', ')}. A ${size} ${saved.style} widget fits ${widgetMaxMetrics(size, saved.style, !!saved.actions?.length)}${saved.style === 'chart' ? ', and only numbers with a history' : ''}.`
      );
    }
  }
  if (fields.sections && !mixed) {
    notes.push('sections are only drawn with the mixed style.');
  } else if (fields.sections) {
    const max = widgetMaxSections(size);
    if (fields.sections.length > max) {
      notes.push(
        `A ${size} widget fits ${max} sections; the rest were left out.`
      );
    }
    fields.sections.slice(0, max).forEach((section, i) => {
      const left = missing(section.metrics, saved.sections?.[i]?.metrics ?? []);
      if (left.length > 0) {
        notes.push(`Left out of section ${i + 1}: ${left.join(', ')}.`);
      }
    });
  }
  const buttons = (fields.buttons ?? []).filter(
    (button) => !saved.actions?.includes(button)
  );
  if (buttons.length > 0) {
    notes.push(
      `Buttons left out: ${buttons.join(', ')}. ${size} fits ${WIDGET_FAMILY_MAX_ACTIONS[size]}.`
    );
  }
  return notes;
}

/** The widget under the names the tool takes, so what is read can be sent back. */
function describeWidget(layout: WidgetLayout): string {
  const { version: _v, updatedAt: _u, actions, ...rest } = layout;
  return JSON.stringify({ ...rest, ...(actions ? { buttons: actions } : {}) });
}

const listLine = (layout: WidgetLayout) =>
  `**${layout.name}** — ${layout.family}, ${layout.style}\n  Shows: ${layout.metrics
    .map((m) => m.label || m.name || m.metric)
    .join(', ')}\n  ID: ${layout.id}`;

function optionsText(own: OwnSources): string {
  const sizes = WIDGET_FAMILIES.map((family) => {
    const styles = WIDGET_FAMILY_STYLES[family]
      .map((style) =>
        style === 'mixed'
          ? `mixed (2-${widgetMaxSections(family)} sections)`
          : `${style} (${widgetMaxMetrics(family, style)})`
      )
      .join(', ');
    return `- ${family}: ${styles}; ${WIDGET_FAMILY_MAX_ACTIONS[family]} buttons`;
  });
  const sections = (['medium', 'large'] as const).map(
    (family) =>
      `- ${family}: ${WIDGET_SECTION_STYLES.map((style) => `${style} (${widgetSectionMaxMetrics(family, style)})`).join(', ')}`
  );
  const more = CUSTOM_REPORT_METRIC_KEYS.filter(isWidgetReportSource);
  const list = (entries: Map<string, string>, key: (id: string) => string) =>
    [...entries].map(([id, name]) => `- ${name}: ${key(id)}`).join('\n') ||
    '- none';
  return `# Widget options

Styles by size, with how many numbers each fits (first is the default):
${sizes.join('\n')}

Section styles in a mixed widget:
${sections.join('\n')}

Numbers: ${WIDGET_METRICS.join(', ')}
Without a history, so not for charts: ${WIDGET_METRICS.filter((m) => !widgetMetricHistory(m)).join(', ')}
More numbers, written report:<key>: ${more.join(', ')}
Colors: ${WIDGET_ACCENTS.join(', ')}, or #rrggbb
Buttons: ${WIDGET_ACTIONS.join(', ')}

The user's own measurements:
${list(own.categories, (id) => widgetReportMetric(customReportSourceKey({ kind: 'category', categoryId: id })))}

Saved custom reports, for chart.reportId:
${list(own.reports, (id) => id)}`;
}

const NEW_WIDGET_HELP =
  'Tell the user: open the SparkyFitness app on the phone once so it picks the widget up. Then add "Custom widget" to the Home Screen (or the Lock Screen on iPhone). On Android, choose the widget when asked; on iPhone, touch and hold it, tap Edit Widget and choose it. Only the user can place a widget.';
const CHANGED_WIDGET_HELP =
  'Tell the user: it changes on the phone the next time the SparkyFitness app is opened.';

function saved(
  layout: WidgetLayout,
  fields: WidgetToolFields,
  verb: 'created' | 'updated'
): string {
  return [
    formatConfirmation(`Widget **${layout.name}** ${verb} (ID: ${layout.id}).`),
    ...fitNotes(fields, layout).map((note) => `Note: ${note}`),
    `Saved as: ${describeWidget(layout)}`,
    verb === 'created' ? NEW_WIDGET_HELP : CHANGED_WIDGET_HELP,
  ].join('\n\n');
}

export function buildWidgetTools(userId: string, tz: string) {
  return {
    sparky_manage_widgets: tool({
      description: `Phone widgets: design, change and delete the custom widgets the user's SparkyFitness app shows on iPhone (iOS 17+) and Android. You save the design; the user places it on their screen. The lock sizes and StandBy work on iPhone only. Up to ${WIDGET_LIMIT} widgets.

This tool takes a FLAT object with an "action" field. Do NOT nest fields under the action name.

Actions:
- action: 'list_widgets' — the user's widgets, each with its ID
- action: 'get_widget' (fields: id) — one widget's full design
- action: 'get_widget_options' — sizes, styles, every number a widget can show, and the user's own measurements and saved reports. Read it before the first create_widget
- action: 'create_widget' (fields: name, metrics or sections, optional family, style, accent, chart, buttons, change, background, showTitle, standByFriendly)
- action: 'update_widget' (fields: id and only the fields to change; a list replaces the whole list)
- action: 'delete_widget' (fields: id) — also blanks it wherever the user placed it

Pick a size that fits what was asked: small fits 2 numbers, medium 4, large 8.`,
      inputSchema: manageWidgetsInput,
      execute: async (rawArgs) => {
        const normalized = normalizeActionArgs(
          rawArgs,
          tz,
          VALID_ACTIONS,
          (args) => {
            if (args.id === undefined) {
              return args.name === undefined ? 'list_widgets' : 'create_widget';
            }
            return Object.keys(args).length > 1
              ? 'update_widget'
              : 'get_widget';
          }
        );
        const parsed = manageWidgetsSchema.safeParse(normalized);
        if (!parsed.success) return formatZodError(parsed.error);
        const args: ManageWidgetsInput = parsed.data;
        try {
          switch (args.action) {
            case 'list_widgets': {
              const { layouts } = await listWidgetLayouts(userId);
              return formatList(layouts, 'Widgets', listLine);
            }
            case 'get_widget': {
              const layout = await getWidgetLayout(userId, args.id);
              return layout
                ? `# ${layout.name}\n\n${describeWidget(layout)}`
                : ERRORS.NOT_FOUND('Widget', args.id);
            }
            case 'get_widget_options':
              return optionsText(await loadOwnSources(userId));
            case 'create_widget': {
              const { action: _action, ...fields } = args;
              const own = needsSources(fields)
                ? await loadOwnSources(userId)
                : NO_SOURCES;
              checkSources(fields, own);
              const mixed =
                fields.style === 'mixed' || (!fields.style && fields.sections);
              const family = fields.family ?? (mixed ? 'medium' : 'small');
              const style =
                fields.style ??
                (mixed
                  ? 'mixed'
                  : fields.chart
                    ? 'chart'
                    : defaultStyleForFamily(family));
              const layout = await createWidgetLayout(
                userId,
                withNames(
                  applyFields(
                    {
                      id: randomUUID(),
                      name: args.name,
                      family,
                      style,
                      // Replaced by the call's numbers; a report or sections need some.
                      metrics: [{ metric: 'calories_eaten' }],
                    },
                    fields
                  ),
                  own
                )
              );
              return saved(layout, fields, 'created');
            }
            case 'update_widget': {
              const { action: _action, id, ...fields } = args;
              const own = needsSources(fields)
                ? await loadOwnSources(userId)
                : NO_SOURCES;
              checkSources(fields, own);
              const layout = await updateWidgetLayout(userId, id, (current) =>
                withNames(applyFields(current, fields), own)
              );
              return layout
                ? saved(layout, fields, 'updated')
                : ERRORS.NOT_FOUND('Widget', id);
            }
            case 'delete_widget': {
              const name = await deleteWidgetLayout(userId, args.id);
              return name === null
                ? ERRORS.NOT_FOUND('Widget', args.id)
                : `${formatConfirmation(`Widget **${name}** deleted.`)}\n\n${CHANGED_WIDGET_HELP}`;
            }
          }
        } catch (error) {
          if (error instanceof WidgetInputError) {
            return ERRORS.VALIDATION(error.message);
          }
          // A color or a background the shared contract refuses.
          if (error instanceof ZodError) return formatZodError(error);
          if (error instanceof WidgetLayoutLimitError) {
            return ERRORS.VALIDATION(
              `${error.message}. Ask the user which one to delete first.`
            );
          }
          log('error', '[Widgets Tool] Error:', error);
          return ERRORS.DB_ERROR(error);
        }
      },
    }),
  };
}
