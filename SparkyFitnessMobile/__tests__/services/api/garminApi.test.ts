import { apiFetch } from '../../../src/services/api/apiClient';
import { fetchGarminLink } from '../../../src/services/api/garminApi';

jest.mock('../../../src/services/api/apiClient');
jest.mock('../../../src/services/storage', () => ({
  getActiveServerConfigId: jest.fn().mockResolvedValue('server-1'),
}));

const mockedApiFetch = jest.mocked(apiFetch);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('fetchGarminLink', () => {
  it('is true for a sign-in connection', async () => {
    mockedApiFetch.mockResolvedValue({
      isLinked: true,
      providerType: 'garmin',
    } as never);
    await expect(fetchGarminLink()).resolves.toMatchObject({ canSend: true });
  });

  it('is false for a Personal API key connection, which cannot send workouts', async () => {
    mockedApiFetch.mockResolvedValue({
      isLinked: true,
      providerType: 'garmin_personal',
    } as never);
    await expect(fetchGarminLink()).resolves.toMatchObject({ canSend: false });
  });

  it('is true for an older server that sends no provider type', async () => {
    mockedApiFetch.mockResolvedValue({ isLinked: true } as never);
    await expect(fetchGarminLink()).resolves.toMatchObject({ canSend: true });
  });

  it('is false when nothing is linked', async () => {
    mockedApiFetch.mockResolvedValue({ isLinked: false } as never);
    await expect(fetchGarminLink()).resolves.toMatchObject({ canSend: false });
  });

  it('says which account on which server answered', async () => {
    mockedApiFetch.mockResolvedValue({
      isLinked: true,
      accountKey: 'abc',
    } as never);
    await expect(fetchGarminLink()).resolves.toEqual({
      canSend: true,
      accountKey: 'abc',
      serverId: 'server-1',
    });
  });
});
