/** The link with the scheme calendar apps open as a subscription. */
export const webcalLink = (feedUrl: string): string =>
  feedUrl.replace(/^https?:/i, 'webcal:');

/** Google Calendar's page that asks to add the link as a calendar. */
export const googleCalendarLink = (feedUrl: string): string =>
  `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcalLink(feedUrl))}`;
