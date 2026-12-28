import { z } from 'zod';
import { MAX_WIDGET_LAYOUTS } from '../../utils/widgetLayout.ts';

/**
 * `/api/v2/widget-layouts`: the custom widgets a person built, kept on their
 * account so an AI assistant can make and change them and each of their phones
 * can show them. The newest change to a widget wins, by its `updatedAt`; a
 * deleted one is remembered, so a phone that was away does not bring it back.
 */

const widgetIdSchema = z.string().min(1).max(64);

export const deletedWidgetLayoutSchema = z.object({
  id: widgetIdSchema,
  /** Epoch ms. */
  deletedAt: z.number().int().nonnegative(),
});
export type DeletedWidgetLayout = z.infer<typeof deletedWidgetLayoutSchema>;

/** Most deletions one request can carry. */
export const MAX_DELETED_WIDGET_LAYOUTS = 200;

export const widgetLayoutsResponseSchema = z.object({
  /** Whose widgets these are, so a phone never sends one account's to another. */
  accountId: z.string().min(1),
  /**
   * Each a `WidgetLayout`, read one by one with `widgetLayoutSchema`: one that
   * a newer app wrote must not hide the rest.
   */
  layouts: z.array(z.unknown()),
  deleted: z.array(deletedWidgetLayoutSchema),
});
export type WidgetLayoutsResponse = z.infer<typeof widgetLayoutsResponseSchema>;

export const syncWidgetLayoutsBodySchema = z.object({
  /** The account the phone read these for; refused when it is not the caller. */
  accountId: z.string().min(1),
  layouts: z.array(z.unknown()).max(MAX_WIDGET_LAYOUTS),
  deleted: z.array(deletedWidgetLayoutSchema).max(MAX_DELETED_WIDGET_LAYOUTS),
});
export type SyncWidgetLayoutsBody = z.infer<typeof syncWidgetLayoutsBodySchema>;
