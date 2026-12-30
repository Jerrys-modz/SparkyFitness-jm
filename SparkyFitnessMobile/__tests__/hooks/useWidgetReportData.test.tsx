import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  CUSTOM_REPORT_METRIC_KEYS,
  normalizeWidgetLayout,
  widgetReportMetric,
} from '@workspace/shared';

import { useWidgetReportData } from '../../src/hooks/useWidgetReportData';
import { fetchCustomReportData } from '../../src/services/api/customReportsApi';
import { useWidgetLayoutStore } from '../../src/stores/widgetLayoutStore';

jest.mock('../../src/services/api/customReportsApi', () => ({
  fetchCustomReportData: jest.fn(),
}));
const mockReportList = jest.fn((_options: unknown) => ({ reports: [] }));
jest.mock('../../src/hooks/useCustomReports', () => ({
  useCustomReportList: (options: unknown) => mockReportList(options),
}));
jest.mock('../../src/hooks/useEnergyUnit', () => ({
  useEnergyUnit: () => 'kcal',
}));
jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: undefined }),
}));
jest.mock('../../src/hooks/useRefetchOnFocus', () => ({
  useRefetchOnFocus: jest.fn(),
}));

const mockFetch = jest.mocked(fetchCustomReportData);
const DAY = '2026-12-28';

const setLayout = (style: 'list' | 'chart', metrics: string[]) =>
  useWidgetLayoutStore.setState({
    layouts: [
      normalizeWidgetLayout({
        id: 'w1',
        name: 'W',
        family: 'large',
        style,
        metrics: metrics.map((metric) => ({ metric })) as never,
      }),
    ],
  });

const run = (enabled = true) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return renderHook(() => useWidgetReportData({ date: DAY, enabled }), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

describe('useWidgetReportData', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch.mockImplementation(async (metrics) => ({
      metrics: Object.fromEntries(metrics.map((m) => [m, { [DAY]: 10 }])),
      categories: {},
    }));
  });

  it('requests nothing for widgets of built-in numbers, or while disabled', () => {
    setLayout('list', ['protein', 'steps']);
    const builtIn = run();
    expect(builtIn.result.current).toEqual({
      values: {},
      charts: {},
      changes: {},
    });
    builtIn.unmount();
    setLayout('list', ['report:fiber']);
    run(false);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockReportList).toHaveBeenLastCalledWith({ enabled: false });
  });

  it('returns the numbers and charts saved widgets show', async () => {
    setLayout('chart', ['steps', 'report:fiber']);
    const { result } = run();
    await waitFor(() =>
      expect(result.current.charts.w1?.series).toHaveLength(2)
    );
    expect(result.current.values['report:fiber']).toMatchObject({
      text: '10',
    });
  });

  it('asks for at most twelve metrics at a time', async () => {
    const keys = CUSTOM_REPORT_METRIC_KEYS.filter(
      (key) => key !== 'meditated'
    ).slice(0, 16);
    useWidgetLayoutStore.setState({
      layouts: [0, 8].map((from) =>
        normalizeWidgetLayout({
          id: `w${from}`,
          name: 'W',
          family: 'large',
          style: 'list',
          metrics: keys
            .slice(from, from + 8)
            .map((key) => ({ metric: widgetReportMetric(key) })),
        })
      ),
    });
    const { result } = run();
    await waitFor(() =>
      expect(Object.keys(result.current.values).length).toBeGreaterThan(12)
    );
    expect(mockFetch.mock.calls.map(([metrics]) => metrics.length)).toEqual([
      12, 4,
    ]);
  });
});
