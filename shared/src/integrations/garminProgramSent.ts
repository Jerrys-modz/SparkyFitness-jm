/**
 * What "this program was sent to Garmin through <day>" belongs to: one linked
 * Garmin account and one start of one program (and on the app, one server).
 * Both apps keep the day under this, so switching any of them, or unlinking,
 * never shows another one's state. Null while any part is unknown.
 */
export function garminProgramSentScope(parts: {
  /** From the Garmin status; it already stands for one person's one account. */
  accountKey: string | null | undefined;
  program: { program_id: string; start_date: string | null } | null | undefined;
  /** The app's saved server; the web only has its own. */
  serverId?: string;
}): string | null {
  const { accountKey, program, serverId } = parts;
  if (!accountKey || !program) return null;
  return [
    ...(serverId ? [serverId] : []),
    accountKey,
    program.program_id,
    program.start_date ?? 'any',
  ].join('|');
}
