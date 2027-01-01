import {
  normalizeWidgetLayout,
  type WidgetLayoutInput,
  type WidgetLayoutsResponse,
} from '@workspace/shared';
import { Platform } from 'react-native';

import { ApiError } from '../../src/services/api/errors';
import {
  fetchWidgetLayouts,
  sendWidgetLayouts,
} from '../../src/services/api/widgetLayoutsApi';
import { bumpAccountGeneration } from '../../src/offline/accountGeneration';
import { getActiveServerConfig } from '../../src/services/storage';
import { syncWidgetLayouts } from '../../src/services/widgetLayoutAccountSync';
import { useWidgetLayoutStore } from '../../src/stores/widgetLayoutStore';

jest.mock('../../src/services/LogService', () => ({ addLog: jest.fn() }));
jest.mock('../../src/services/api/widgetLayoutsApi', () => ({
  fetchWidgetLayouts: jest.fn(),
  sendWidgetLayouts: jest.fn(),
}));
jest.mock('../../src/services/storage', () => ({
  ...jest.requireActual('../../src/services/storage'),
  getActiveServerConfig: jest.fn(),
}));

const fetchMock = jest.mocked(fetchWidgetLayouts);
const sendMock = jest.mocked(sendWidgetLayouts);
const store = useWidgetLayoutStore;

const widget = (over: Partial<WidgetLayoutInput> = {}) =>
  normalizeWidgetLayout({
    id: 'ai',
    name: 'By Sparky',
    family: 'small',
    style: 'value',
    metrics: [{ metric: 'report:fiber' }],
    updatedAt: 5,
    ...over,
  });
const answer = (
  over: Partial<WidgetLayoutsResponse> = {}
): WidgetLayoutsResponse => ({
  accountId: 'me',
  layouts: [],
  deleted: [],
  ...over,
});
const useServer = (id: string) =>
  jest
    .mocked(getActiveServerConfig)
    .mockResolvedValue({ id, url: 'https://example.test' } as never);

describe('syncWidgetLayouts', () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    store.setState({ layouts: [], owners: {}, deleted: {} });
    useServer('server');
  });
  afterAll(() => {
    Object.defineProperty(Platform, 'OS', {
      value: originalOS,
      configurable: true,
    });
  });

  it('brings in a widget made by an assistant and names its numbers', async () => {
    fetchMock.mockResolvedValue(answer({ layouts: [widget()] }));
    await syncWidgetLayouts();
    const [layout] = store.getState().layouts;
    expect(layout?.name).toBe('By Sparky');
    expect(layout?.metrics[0]?.name).toBeTruthy();
    // Nothing changed here, so nothing goes up.
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('sends what was built and deleted here', async () => {
    const id = store.getState().addLayout({
      name: 'Mine',
      family: 'small',
      style: 'ring',
      metrics: [{ metric: 'protein' }],
    })!;
    const mine = store.getState().layouts[0]!;
    fetchMock.mockResolvedValueOnce(answer());
    sendMock.mockResolvedValueOnce(answer({ layouts: [mine] }));
    await syncWidgetLayouts();
    expect(sendMock.mock.calls[0]![1]).toEqual({
      accountId: 'me',
      layouts: [mine],
      deleted: [],
    });
    expect(store.getState().owners).toEqual({ [id]: 'me' });

    store.getState().deleteLayout(id);
    const { deletedAt } = store.getState().deleted[id]!;
    fetchMock.mockResolvedValueOnce(answer({ layouts: [mine] }));
    sendMock.mockResolvedValueOnce(answer({ deleted: [{ id, deletedAt }] }));
    await syncWidgetLayouts();
    expect(sendMock.mock.calls[1]![1].deleted).toEqual([{ id, deletedAt }]);
    expect(store.getState()).toMatchObject({ layouts: [], deleted: {} });
  });

  it('drops an answer that arrives after the account changed', async () => {
    fetchMock.mockImplementationOnce(async () => {
      bumpAccountGeneration();
      return answer({ layouts: [widget()] });
    });
    await syncWidgetLayouts();
    expect(store.getState().layouts).toEqual([]);
  });

  it('keeps the widgets when offline and runs again when asked meanwhile', async () => {
    store.setState({ layouts: [widget()] });
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    fetchMock.mockResolvedValue(answer({ layouts: [widget()] }));
    await Promise.all([syncWidgetLayouts(), syncWidgetLayouts()]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.getState().layouts).toHaveLength(1);
  });

  it('stops asking a server that does not keep widgets', async () => {
    useServer('old-server');
    fetchMock.mockRejectedValue(new ApiError('Not found', 404));
    await syncWidgetLayouts();
    await syncWidgetLayouts();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('works on Android too', async () => {
    Object.defineProperty(Platform, 'OS', {
      value: 'android',
      configurable: true,
    });
    fetchMock.mockResolvedValue(answer({ layouts: [widget()] }));
    await syncWidgetLayouts();
    expect(store.getState().layouts).toHaveLength(1);
  });
});
