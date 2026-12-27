/**
 * Writes an iCalendar file (RFC 5545) of all-day events. Pure text: the caller
 * supplies the words and a stable identity for each event.
 */

export interface AllDayEvent {
  /** Stays the same for the life of the event, also when its day changes. */
  uid: string;
  /** The person's own calendar day, YYYY-MM-DD. Never converted to UTC. */
  day: string;
  summary: string;
  description?: string;
  url?: string;
}

export interface CalendarFile {
  name: string;
  /** When the file was made. */
  createdAt: Date;
  /** How often a reader is asked to look again, in minutes. */
  refreshMinutes: number;
  events: readonly AllDayEvent[];
}

const MAX_LINE_BYTES = 75;

/** Escapes a TEXT value: backslash, semicolon, comma and line breaks. */
export function escapeCalendarText(text: string): string {
  return (
    text
      .replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n')
      // Control characters are not allowed in a content line at all.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .replace(/[\\;,]/g, (char) => `\\${char}`)
      .replace(/\n/g, '\\n')
  );
}

/** UTF-8 length of one character. A lone surrogate is written as U+FFFD. */
function utf8Length(char: string): number {
  const code = char.codePointAt(0) ?? 0;
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  return code < 0x10000 ? 3 : 4;
}

/**
 * Folds a content line to at most 75 bytes per line; the space that starts a
 * continuation counts. A character such as an emoji is never split.
 */
export function foldCalendarLine(line: string): string {
  let out = '';
  let bytes = 0;
  for (const char of line) {
    const size = utf8Length(char);
    if (bytes + size > MAX_LINE_BYTES) {
      out += '\r\n ';
      bytes = 1;
    }
    out += char;
    bytes += size;
  }
  return out;
}

const dateValue = (day: string): string => day.replace(/-/g, '');

const timestamp = (at: Date): string =>
  at
    .toISOString()
    .replace(/\.\d{3}/, '')
    .replace(/[-:]/g, '');

/** The whole file, with CRLF line ends. */
export function buildCalendarFile(file: CalendarFile): string {
  const stamp = timestamp(file.createdAt);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SparkyFitness//Workouts//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeCalendarText(file.name)}`,
    `REFRESH-INTERVAL;VALUE=DURATION:PT${file.refreshMinutes}M`,
    `X-PUBLISHED-TTL:PT${file.refreshMinutes}M`,
  ];
  for (const event of file.events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.uid}`,
      `DTSTAMP:${stamp}`,
      // With no end, an all-day event lasts exactly its one day.
      `DTSTART;VALUE=DATE:${dateValue(event.day)}`,
      `SUMMARY:${escapeCalendarText(event.summary)}`
    );
    if (event.description) {
      lines.push(`DESCRIPTION:${escapeCalendarText(event.description)}`);
    }
    if (event.url) lines.push(`URL:${event.url}`);
    // A workout never makes the person look busy.
    lines.push('TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map((line) => `${foldCalendarLine(line)}\r\n`).join('');
}
