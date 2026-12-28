import {
  CUSTOM_REPORT_CHART_TYPES,
  MAX_WIDGET_LAYOUTS,
  WIDGET_ACCENTS,
  WIDGET_ACTIONS,
  WIDGET_CHANGE_PERIODS,
  WIDGET_CHART_RANGES,
  WIDGET_FAMILIES,
  WIDGET_LABEL_MAX_LENGTH,
  WIDGET_NAME_MAX_LENGTH,
  WIDGET_SECTION_STYLES,
  WIDGET_STYLES,
} from '@workspace/shared';
import { z } from 'zod';

export const WIDGET_TOOL_ACTIONS = [
  'list_widgets',
  'get_widget',
  'get_widget_options',
  'create_widget',
  'update_widget',
  'delete_widget',
] as const;

// Plain JSON types only: this is published to models and MCP clients. The shared
// widgetLayoutSchema checks the result, numbers and colors included.
const colorField = z
  .string()
  .describe(`One of ${WIDGET_ACCENTS.join(', ')}, or any color as #rrggbb`);

const numbersField = z
  .array(
    z.object({
      metric: z
        .string()
        .describe(
          'A number from get_widget_options, e.g. "protein" or "report:fiber"'
        ),
      label: z
        .string()
        .max(WIDGET_LABEL_MAX_LENGTH)
        .optional()
        .describe("Shown in place of the number's own name"),
      accent: colorField.optional(),
    })
  )
  .min(1)
  .max(8);

const chartField = z.object({
  days: z
    .number()
    .refine((days) => (WIDGET_CHART_RANGES as readonly number[]).includes(days))
    .optional()
    .describe(`Days shown: ${WIDGET_CHART_RANGES.join(', ')}`),
  type: z.enum(CUSTOM_REPORT_CHART_TYPES).optional(),
  trend: z
    .boolean()
    .optional()
    .describe('Dashed line of the overall direction'),
  goal: z.boolean().optional().describe("Dotted line at today's goal"),
  reportId: z
    .string()
    .optional()
    .describe(
      'Draw this saved custom report (ID from get_widget_options) instead of the numbers. An empty string goes back to the numbers.'
    ),
});

const layoutFields = {
  name: z.string().trim().min(1).max(WIDGET_NAME_MAX_LENGTH).optional(),
  family: z
    .enum(WIDGET_FAMILIES)
    .optional()
    .describe('The size it is designed for. The lock* ones are Lock Screen'),
  style: z.enum(WIDGET_STYLES).optional(),
  metrics: numbersField
    .optional()
    .describe('The numbers shown, in order. Replaces the whole list'),
  accent: colorField.optional().describe('Main color'),
  showTitle: z.boolean().optional().describe("Show the widget's name"),
  standByFriendly: z
    .boolean()
    .optional()
    .describe('Larger numbers and no name, for StandBy'),
  chart: chartField.optional().describe("For the 'chart' style"),
  sections: z
    .array(
      z.object({
        style: z.enum(WIDGET_SECTION_STYLES),
        metrics: numbersField,
        chart: chartField.optional(),
      })
    )
    .max(3)
    .optional()
    .describe(
      "For the 'mixed' style: its parts, each with its own style and numbers. Replaces the whole list"
    ),
  buttons: z
    .array(z.enum(WIDGET_ACTIONS))
    .max(4)
    .optional()
    .describe('Buttons to tap, Home Screen sizes only. [] removes them'),
  change: z
    .enum([...WIDGET_CHANGE_PERIODS, 'none'])
    .optional()
    .describe('Compare each number with last week or last month'),
  background: z
    .object({
      kind: z.enum(['none', 'dark', 'solid', 'gradient']),
      color: z.string().optional().describe('#rrggbb, for solid and gradient'),
      color2: z.string().optional().describe('#rrggbb, the gradient end'),
    })
    .optional()
    .describe('Home Screen background; none follows the system'),
};

const idField = z.string().min(1).max(64);

const createSchema = z
  .object({
    action: z.literal('create_widget'),
    ...layoutFields,
    name: z.string().trim().min(1).max(WIDGET_NAME_MAX_LENGTH),
  })
  .strict()
  .refine((args) => args.metrics || args.sections || args.chart?.reportId, {
    message: 'Give the numbers to show (metrics, or sections for a mixed one).',
    path: ['metrics'],
  });

const updateSchema = z
  .object({
    action: z.literal('update_widget'),
    id: idField,
    ...layoutFields,
  })
  .strict()
  .refine((args) => Object.keys(args).length > 2, {
    message: 'Provide at least one field to change.',
  });

export const manageWidgetsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list_widgets') }).strict(),
  z.object({ action: z.literal('get_widget'), id: idField }).strict(),
  z.object({ action: z.literal('get_widget_options') }).strict(),
  createSchema,
  updateSchema,
  z.object({ action: z.literal('delete_widget'), id: idField }).strict(),
]);
export type ManageWidgetsInput = z.infer<typeof manageWidgetsSchema>;
export type WidgetToolFields = Omit<
  z.infer<typeof updateSchema>,
  'action' | 'id'
>;

// Flat shape published to the LLM as `inputSchema`. Strict per-action
// validation still runs in the tool handler via safeParse.
export const manageWidgetsInput = z.object({
  action: z
    .enum(WIDGET_TOOL_ACTIONS)
    .optional()
    .describe('What to do. create_widget saves a new widget'),
  id: z
    .string()
    .optional()
    .describe('Widget ID, for get_widget, update_widget and delete_widget'),
  ...layoutFields,
});

export const WIDGET_LIMIT = MAX_WIDGET_LAYOUTS;
