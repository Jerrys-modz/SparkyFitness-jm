import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MenuScanResponse } from '@workspace/shared';
import MenuResultsScreen from '../../src/screens/MenuResultsScreen';
import { scanMenu } from '../../src/services/api/menuScanApi';
import { ApiError } from '../../src/services/api/errors';
import { useEstimateFoodPhoto } from '../../src/hooks/useEstimateFoodPhoto';

jest.mock('../../src/services/api/menuScanApi', () => ({
  ...jest.requireActual('../../src/services/api/menuScanApi'),
  scanMenu: jest.fn(),
}));

jest.mock('../../src/hooks/useEstimateFoodPhoto', () => ({
  useEstimateFoodPhoto: jest.fn(),
}));

jest.mock('../../src/hooks/useEnergyUnit', () => ({
  useEnergyUnit: () => 'kcal',
}));

jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({ base64: async () => 'abc' })),
}));

const range = { low: 400, high: 600 };
const macros = { low: 10, high: 30 };
const response: MenuScanResponse = {
  dishes: [
    {
      name: 'Pad Thai',
      description: 'Rice noodles',
      section: 'Mains',
      caloriesFromMenu: false,
      calories: range,
      protein: macros,
      carbs: macros,
      fat: macros,
      allergenMentions: ['peanuts'],
      reason: { code: 'leaves', kcal: 400 },
    },
  ],
  bestFit: [0],
  ranking: 'fit',
  dishesOmitted: true,
};

const mutate = jest.fn();
const navigate = jest.fn();

const renderScreen = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MenuResultsScreen
        navigation={{ navigate, getParent: jest.fn() } as never}
        route={
          {
            key: 'menu',
            name: 'MenuResults',
            params: {
              date: '2026-12-27',
              photos: [{ uri: 'file:///menu.jpg' }],
            },
          } as never
        }
      />
    </QueryClientProvider>
  );

describe('MenuResultsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(useEstimateFoodPhoto)
      .mockReturnValue({ mutate, isPending: false } as never);
  });

  it('shows the ranked dishes and estimates the one picked', async () => {
    jest.mocked(scanMenu).mockResolvedValue(response);
    const screen = renderScreen();

    await waitFor(() => screen.getByText('Best fit'));
    expect(jest.mocked(scanMenu).mock.calls[0]?.[0]).toMatchObject({
      images: [{ image: 'abc', mime_type: 'image/jpeg' }],
      date: '2026-12-27',
    });
    expect(screen.getAllByText('Pad Thai')).toHaveLength(2);
    expect(screen.getAllByText(/Mentions/)).toHaveLength(2);
    expect(screen.getByText(/some dishes were left out/)).toBeTruthy();

    fireEvent.press(screen.getByTestId('menu-dish-best-0'));
    expect(mutate.mock.calls[0]?.[0]).toEqual({
      description: 'Pad Thai. Rice noodles',
    });
  });

  it('says when the AI service is not set up', async () => {
    jest
      .mocked(scanMenu)
      .mockRejectedValue(
        new ApiError('nope', 400, JSON.stringify({ code: 'NO_AI_CONFIGURED' }))
      );
    const screen = renderScreen();

    await waitFor(() => screen.getByText(/needs an AI service/));
    expect(scanMenu).toHaveBeenCalledTimes(1);
  });

  it('says when there is no connection', async () => {
    jest.mocked(scanMenu).mockRejectedValue(new TypeError('Network failed'));
    const screen = renderScreen();

    await waitFor(() => screen.getByText(/needs a connection/));
  });
});
