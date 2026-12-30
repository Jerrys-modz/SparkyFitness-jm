import { z } from 'zod';

export const widgetLayoutsIdSchema = z.string();

export const widgetLayoutsSchema = z.object({
  user_id: z.string(),
  id: widgetLayoutsIdSchema,
  /** A `WidgetLayout`; null once the widget was deleted. */
  layout: z.unknown().nullable(),
  /** Epoch ms of the last edit or the deletion. A bigint, so pg returns text. */
  changed_at: z.coerce.number(),
  created_at: z.coerce.date(),
});
