import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import type { GarminRecord } from '@workspace/shared';

import GarminRecordsScreen from '../../src/screens/GarminRecordsScreen';
import { initializeI18n } from '../../src/localization/i18n';
import type { RootStackScreenProps } from '../../src/types/navigation';

const mockRefetch = jest.fn();
let mockQuery: {
  data?: GarminRecord[];
  isLoading: boolean;
  isError: boolean;
} = { isLoading: false, isError: false };
jest.mock('../../src/hooks/useGarminRecords', () => ({
  useGarminRecords: () => ({ ...mockQuery, refetch: mockRefetch }),
}));
let mockPreferences = {};
jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: mockPreferences }),
}));
jest.mock('../../src/hooks/useReportCustomization', () => ({
  useReportCustomization: () => ({
    window: {
      startDate: '2026-04-01',
      endDate: '2026-05-01',
      chartRange: '30d',
      days: 30,
    },
    rangeProps: {},
  }),
}));
jest.mock('../../src/hooks/useScreenHeader', () => ({
  useScreenHeader: () => null,
}));
jest.mock('../../src/components/ActiveWorkoutBar', () => ({
  useActiveWorkoutBarPadding: () => 0,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../src/components/TrendBarChart', () => {
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ title }: { title: string }) => <Text>{title}</Text>,
  };
});

const base = { key: 'k', date: '2026-04-20', time: null, has_detail: false };
const records: GarminRecord[] = [
  {
    ...base,
    id: 'pr-5k',
    kind: 'personal_record',
    data: { type_id: 3, value: 1265 },
  },
  {
    ...base,
    id: 'pr-longest',
    kind: 'personal_record',
    data: { type_id: 7, value: 16093.44 },
  },
  {
    ...base,
    id: 'ecg-1',
    kind: 'ecg',
    has_detail: true,
    data: { classification: 'SINUS_NORMAL', symptoms: [] },
  },
  {
    ...base,
    id: 'ecg-2',
    kind: 'ecg',
    data: { classification: 'INCONCLUSIVE_LOW_HEART_RATE', symptoms: [] },
  },
];

describe('GarminRecordsScreen', () => {
  const navigate = jest.fn();
  const props = {
    navigation: { navigate },
    route: { key: 'GarminRecords', name: 'GarminRecords' },
  } as unknown as RootStackScreenProps<'GarminRecords'>;

  beforeAll(async () => {
    await initializeI18n('en');
  });
  beforeEach(() => {
    jest.clearAllMocks();
    mockPreferences = {};
    mockQuery = { data: records, isLoading: false, isError: false };
  });

  it("shows records in the person's units and only the sections with data", () => {
    mockPreferences = { default_distance_unit: 'miles' };
    const { getByText, queryByText } = render(
      <GarminRecordsScreen {...props} />
    );
    expect(getByText('Fastest 5 km')).toBeTruthy();
    expect(getByText('21:05')).toBeTruthy();
    expect(getByText('10 mi')).toBeTruthy();
    expect(queryByText('Cycling power')).toBeNull();
    expect(queryByText('Heat acclimation')).toBeNull();
  });

  it('opens an ECG that has a trace, and only that', () => {
    const { getByTestId } = render(<GarminRecordsScreen {...props} />);
    fireEvent.press(getByTestId('garmin-ecg-ecg-2'));
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.press(getByTestId('garmin-ecg-ecg-1'));
    expect(navigate).toHaveBeenCalledWith('GarminEcg', { id: 'ecg-1' });
  });

  it('offers a retry after a failed load', () => {
    mockQuery = { isLoading: false, isError: true };
    const { getByText } = render(<GarminRecordsScreen {...props} />);
    fireEvent.press(getByText('Retry'));
    expect(mockRefetch).toHaveBeenCalled();
  });
});
