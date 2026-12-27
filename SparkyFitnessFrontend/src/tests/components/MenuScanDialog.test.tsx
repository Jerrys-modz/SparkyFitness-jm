import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MenuScanResponse } from '@workspace/shared';
import MenuScanDialog from '@/components/FoodSearch/MenuScanDialog';
import { estimateDescribedFood, scanMenu } from '@/api/Foods/foodService';

jest.mock('@/api/Foods/foodService', () => ({
  scanMenu: jest.fn(),
  estimateDescribedFood: jest.fn(),
}));
jest.mock('@/utils/nutritionLabelScan', () => ({
  prepareLabelImage: jest.fn(async () => ({
    mime_type: 'image/jpeg',
    image: 'abc',
  })),
}));
jest.mock('@/components/ai/FoodPhotoEstimateCard', () => ({
  FoodPhotoEstimateCard: () => <div>review card</div>,
}));
jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({
    energyUnit: 'kcal',
    convertEnergy: (value: number) => value,
    getEnergyUnitString: (unit: string) => unit,
  }),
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

const renderDialog = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MenuScanDialog
        open
        onOpenChange={() => {}}
        date="2026-12-27"
        mealType="Lunch"
      />
    </QueryClientProvider>
  );

const choosePhoto = () =>
  fireEvent.change(screen.getByTestId('menu-photo-input'), {
    target: {
      files: [new File(['x'], 'menu.jpg', { type: 'image/jpeg' })],
    },
  });

describe('MenuScanDialog', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the ranked dishes and opens one for review', async () => {
    jest.mocked(scanMenu).mockResolvedValue(response);
    jest.mocked(estimateDescribedFood).mockResolvedValue({} as never);
    renderDialog();
    choosePhoto();

    await screen.findByText('Best fit');
    expect(jest.mocked(scanMenu).mock.calls[0]?.[0]).toEqual({
      images: [{ mime_type: 'image/jpeg', image: 'abc' }],
      date: '2026-12-27',
    });
    const dishes = screen.getAllByText('Pad Thai');
    expect(dishes).toHaveLength(2);
    expect(screen.getAllByText(/Mentions peanuts/)).toHaveLength(2);
    expect(screen.getByText(/some dishes were left out/)).toBeTruthy();

    fireEvent.click(dishes[0] as HTMLElement);
    await screen.findByText('review card');
    expect(jest.mocked(estimateDescribedFood).mock.calls[0]?.[0]).toBe(
      'Pad Thai. Rice noodles'
    );
  });

  it('says why a scan failed', async () => {
    jest.mocked(scanMenu).mockRejectedValue(new Error('boom'));
    renderDialog();
    choosePhoto();

    await waitFor(() =>
      expect(
        screen.getByText('The menu could not be scanned. Try again.')
      ).toBeTruthy()
    );
  });
});
