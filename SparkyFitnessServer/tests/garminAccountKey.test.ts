import { describe, expect, it } from 'vitest';
import { garminAccountKey } from '../integrations/garminconnect/garminAccountKey.js';

const key = (id: string, external_user_id: string | null, user = 'u1') =>
  garminAccountKey(user, { id, external_user_id });

describe('garminAccountKey', () => {
  it('stays the same when the same account is linked again', () => {
    expect(key('row-1', 'guid-a')).toBe(key('row-2', 'guid-a'));
  });

  it('differs per account and per person, and does not show the account', () => {
    expect(key('row-1', 'guid-b')).not.toBe(key('row-1', 'guid-a'));
    expect(key('row-1', 'guid-a', 'u2')).not.toBe(key('row-1', 'guid-a'));
    expect(key('row-1', 'guid-a')).not.toContain('guid');
  });

  it('is per link while the account is not known', () => {
    expect(key('row-1', null)).not.toBe(key('row-2', null));
    expect(key('row-1', 'garmin_user_u1_x')).not.toBe(
      key('row-1', 'garmin_user_u1_y')
    );
  });
});
