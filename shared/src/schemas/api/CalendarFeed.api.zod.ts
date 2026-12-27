import { z } from 'zod';

/** What `/api/v2/calendar-feed-settings` and the feed itself cover. */
export const CALENDAR_FEED_PAST_DAYS = 14;
export const CALENDAR_FEED_FUTURE_DAYS = 56;

/** Runs take in walking, cycling and other cardio; lifts are the rest. */
export const calendarFeedIncludeSchema = z.enum(['both', 'runs', 'lifts']);
export type CalendarFeedInclude = z.infer<typeof calendarFeedIncludeSchema>;

/** The calendar service that last read the link, from its user agent. */
export const calendarReaderSchema = z.enum([
  'google',
  'apple',
  'outlook',
  'other',
]);
export type CalendarReader = z.infer<typeof calendarReaderSchema>;

export const calendarFeedSchema = z.object({
  include: calendarFeedIncludeSchema,
  hide_details: z.boolean(),
  created_at: z.string(),
  last_read_at: z.string().nullable(),
  last_read_by: calendarReaderSchema.nullable(),
});
export type CalendarFeed = z.infer<typeof calendarFeedSchema>;

/** Response of GET, PATCH and DELETE. Never holds the link. */
export const calendarFeedSettingsResponseSchema = z.object({
  /** Null while the person has no link. */
  feed: calendarFeedSchema.nullable(),
  /**
   * True when the server's address only works on its own network, so Google
   * and Outlook, which read from their own servers, can never reach it.
   */
  private_address: z.boolean(),
});
export type CalendarFeedSettingsResponse = z.infer<
  typeof calendarFeedSettingsResponseSchema
>;

/** Body of POST: makes the link, or replaces it and stops the old one. */
export const createCalendarFeedBodySchema = z.strictObject({
  include: calendarFeedIncludeSchema.optional(),
  hide_details: z.boolean().optional(),
});
export type CreateCalendarFeedBody = z.infer<
  typeof createCalendarFeedBodySchema
>;

/** Response of POST: the only time the link is ever sent. */
export const createCalendarFeedResponseSchema =
  calendarFeedSettingsResponseSchema.extend({
    feed: calendarFeedSchema,
    url: z.string(),
  });
export type CreateCalendarFeedResponse = z.infer<
  typeof createCalendarFeedResponseSchema
>;

/** Body of PATCH: changes what the link shows and keeps the link. */
export const updateCalendarFeedBodySchema = createCalendarFeedBodySchema.refine(
  (body) => body.include !== undefined || body.hide_details !== undefined,
  { message: 'Nothing to change.' }
);
export type UpdateCalendarFeedBody = z.infer<
  typeof updateCalendarFeedBodySchema
>;
