import { createHash } from 'node:crypto';

export function syntheticGarminExternalUserId(userId: string): string {
  return `garmin_user_${userId}`;
}

function isSyntheticGarminExternalUserId(
  userId: string,
  externalUserId: string
): boolean {
  const prefix = syntheticGarminExternalUserId(userId);
  return externalUserId === prefix || externalUserId.startsWith(`${prefix}_`);
}

export function isVerifiedGarminExternalUserId(
  userId: string,
  externalUserId: string | null | undefined
): externalUserId is string {
  return (
    typeof externalUserId === 'string' &&
    externalUserId.length > 0 &&
    !isSyntheticGarminExternalUserId(userId, externalUserId)
  );
}

/**
 * A short opaque key for the Garmin account a person has linked, for clients
 * that keep something per account. The same account keeps it after unlinking
 * and linking again when Garmin told us which account it is; otherwise every
 * link has its own.
 */
export function garminAccountKey(
  userId: string,
  provider: { id: string; external_user_id?: string | null }
): string {
  const account = isVerifiedGarminExternalUserId(
    userId,
    provider.external_user_id
  )
    ? provider.external_user_id
    : `${provider.id}:${provider.external_user_id ?? ''}`;
  return createHash('sha256')
    .update(`${userId}:${account}`)
    .digest('hex')
    .slice(0, 16);
}
