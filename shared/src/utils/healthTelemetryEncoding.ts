/**
 * Packs a workout's bulky fields into one JSON string for upload (#4789).
 *
 * A web application firewall that parses JSON counts every value as an
 * argument, and one GPS track is tens of thousands of them, far past the
 * firewall's limit. A string is one argument however long it is.
 *
 * The app sends this only to a server that lists the feature on
 * `GET /api/health-data/capabilities`: an older server ignores the unknown key
 * and would store the workout without its route.
 */
export const ENCODED_TELEMETRY_FEATURE = 'encodedTelemetry';

export const ENCODED_TELEMETRY_KEY = 'encoded_telemetry';

/** The record fields that travel inside the string. */
export const ENCODED_TELEMETRY_FIELDS = [
  'gps_points',
  'hr_samples',
  'laps',
  'raw_data',
] as const;

/** Returns the record unchanged when it has none of the bulky fields. */
export function encodeHealthTelemetry(record: object): object {
  const rest: Record<string, unknown> = { ...record };
  const packed: Record<string, unknown> = {};
  for (const field of ENCODED_TELEMETRY_FIELDS) {
    if (rest[field] === undefined) continue;
    packed[field] = rest[field];
    delete rest[field];
  }
  if (Object.keys(packed).length === 0) return record;
  rest[ENCODED_TELEMETRY_KEY] = JSON.stringify(packed);
  return rest;
}

/**
 * Restores the packed fields onto the record. A record without the key is
 * returned as it is; null means the key holds something unreadable.
 */
export function decodeHealthTelemetry(record: object): object | null {
  if (!(ENCODED_TELEMETRY_KEY in record)) return record;
  const { [ENCODED_TELEMETRY_KEY]: encoded, ...rest } = record as Record<
    string,
    unknown
  >;
  if (typeof encoded !== 'string') return null;
  let packed: unknown;
  try {
    packed = JSON.parse(encoded);
  } catch {
    return null;
  }
  if (!packed || typeof packed !== 'object' || Array.isArray(packed)) {
    return null;
  }
  for (const field of ENCODED_TELEMETRY_FIELDS) {
    const value = (packed as Record<string, unknown>)[field];
    if (value !== undefined) rest[field] = value;
  }
  return rest;
}
