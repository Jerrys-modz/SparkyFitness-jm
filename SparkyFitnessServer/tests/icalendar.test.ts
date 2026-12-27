import { describe, expect, it } from 'vitest';
import {
  buildCalendarFile,
  escapeCalendarText,
  foldCalendarLine,
  googleCalendarLink,
  RUN_PROGRAM_NAMES,
  RUN_PROGRAMS,
  webcalLink,
} from '@workspace/shared';

const file = (summary: string, description?: string) =>
  buildCalendarFile({
    name: 'SparkyFitness',
    createdAt: new Date('2026-12-27T10:20:30.456Z'),
    refreshMinutes: 60,
    events: [{ uid: 'a@b', day: '2026-12-28', summary, description }],
  });
/** What a reader sees after unfolding and unescaping a value. */
const valueOf = (text: string, name: string) =>
  text
    .replace(/\r\n /g, '')
    .split('\r\n')
    .find((line) => line.startsWith(`${name}:`))!
    .slice(name.length + 1)
    .replace(/\\(.)/g, (_, char: string) => (char === 'n' ? '\n' : char));

describe('calendar file', () => {
  it('writes an all-day event on the given day, with no time or end', () => {
    const text = file('Run');
    expect(text).toContain('\r\nDTSTART;VALUE=DATE:20261228\r\n');
    expect(text).toContain('\r\nDTSTAMP:20261227T102030Z\r\n');
    expect(text).not.toContain('DTEND');
    expect(text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('escapes commas, semicolons, backslashes and line breaks', () => {
    expect(escapeCalendarText('Legs, heavy; push\\pull\r\nnext')).toBe(
      'Legs\\, heavy\\; push\\\\pull\\nnext'
    );
    expect(valueOf(file('Legs, heavy; push'), 'SUMMARY')).toBe(
      'Legs, heavy; push'
    );
  });

  it('cannot be given extra lines by a name', () => {
    const text = file('Run\r\nEND:VEVENT\r\nBEGIN:VALARM\u2028X:1\u0000');
    expect(text.match(/^END:VEVENT/gm)).toHaveLength(1);
    expect(text).not.toMatch(/^(BEGIN:VALARM|X:1)/m);
    expect(text).not.toContain('\u0000');
  });

  it('folds long lines at 75 bytes without splitting an emoji', () => {
    const name = '\u{1F3CB}\u{FE0F} Leg day \u{1F9B5} '.repeat(20).trim();
    const text = file(name, name);
    for (const line of text.split('\r\n')) {
      expect(Buffer.byteLength(line, 'utf8')).toBeLessThanOrEqual(75);
      expect(line).not.toContain('\uFFFD');
    }
    expect(valueOf(text, 'SUMMARY')).toBe(name);
    expect(foldCalendarLine('x'.repeat(75))).toBe('x'.repeat(75));
    expect(foldCalendarLine('x'.repeat(76))).toBe(`${'x'.repeat(75)}\r\n x`);
  });
});

describe('calendar links', () => {
  const url = 'https://fit.example.com/api/v2/calendar-feed/abc.ics';
  it('opens as a subscription', () => {
    expect(webcalLink(url)).toBe(
      'webcal://fit.example.com/api/v2/calendar-feed/abc.ics'
    );
    expect(googleCalendarLink(url)).toBe(
      'https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Ffit.example.com%2Fapi%2Fv2%2Fcalendar-feed%2Fabc.ics'
    );
  });
});

it('names every built-in run program', () => {
  expect(Object.keys(RUN_PROGRAM_NAMES).sort()).toEqual(
    RUN_PROGRAMS.map((program) => program.id).sort()
  );
});
