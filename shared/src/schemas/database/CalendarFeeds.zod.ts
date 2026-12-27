import { z } from 'zod';
import {
  calendarFeedIncludeSchema,
  calendarReaderSchema,
} from '../api/CalendarFeed.api.zod.ts';

export const calendarFeedsSchema = z.object({
  user_id: z.uuid(),
  secret_hash: z.string(),
  include: calendarFeedIncludeSchema,
  hide_details: z.boolean(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
  last_read_at: z.coerce.date().nullable(),
  last_read_by: calendarReaderSchema.nullable(),
});

export type CalendarFeeds = z.infer<typeof calendarFeedsSchema>;
