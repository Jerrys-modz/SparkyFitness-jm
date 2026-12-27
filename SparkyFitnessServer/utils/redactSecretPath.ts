/**
 * A calendar link carries its secret in the address, because calendar services
 * cannot sign in. Nothing may write that address to a log as it is.
 */
const CALENDAR_FEED_PATH = /^\/api\/v2\/calendar-feed\/[^/]+\.ics$/;

/** Whether this path is exactly one calendar file. */
export const isCalendarFeedPath = (path: string): boolean =>
  CALENDAR_FEED_PATH.test(path);

/**
 * The address with any calendar secret replaced. Also covers odd spellings of
 * the path (other case, percent-encoding, a missing or extra part), which the
 * server answers with an error but still logs.
 */
export function redactSecretPath(url: string | undefined): string {
  return (url ?? '')
    .replace(/(calendar(?:-|%2d)feed(?:\/|%2f)+)[^?#\s]*/gi, '$1[redacted]')
    .replace(/[^/?#\s]+\.ics(?![a-z0-9])/gi, '[redacted].ics');
}
