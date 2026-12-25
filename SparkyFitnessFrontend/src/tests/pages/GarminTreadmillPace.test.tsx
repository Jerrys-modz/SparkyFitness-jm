import { fireEvent, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { renderWithClient } from '@/tests/test-utils';
import { GarminTreadmillPace } from '@/pages/Settings/GarminTreadmillPace';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
}));

let mockActingOnBehalf = false;
jest.mock('@/contexts/ActiveUserContext', () => ({
  useActiveUser: () => ({ isActingOnBehalf: mockActingOnBehalf }),
}));
jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({ distanceUnit: 'miles' }),
}));

// Covered by its own test.
jest.mock('@/pages/Settings/PastTreadmillRunsDialog', () => ({
  PastTreadmillRunsDialog: () => null,
}));

const mockPace = jest.fn();
const mockSet = jest.fn();
jest.mock('@/hooks/Settings/useGarminTreadmillPace', () => ({
  useGarminTreadmillPace: () => mockPace(),
  useSetGarminTreadmillPaceMutation: () => ({
    mutate: mockSet,
    isPending: false,
  }),
}));

const field = () => screen.getByLabelText('Treadmill belt pace');
const save = () => screen.getByRole('button', { name: 'Save' });

beforeEach(() => {
  jest.clearAllMocks();
  mockActingOnBehalf = false;
  mockPace.mockReturnValue({ data: { secPerKm: 372.8227 } });
});

it('shows nothing while acting on behalf of someone', () => {
  mockActingOnBehalf = true;
  const { container } = renderWithClient(
    <GarminTreadmillPace providerId="p1" />
  );
  expect(container).toBeEmptyDOMElement();
});

it("shows the saved pace in the person's unit", () => {
  renderWithClient(<GarminTreadmillPace providerId="p1" />);
  expect(field()).toHaveValue('10:00');
  expect(screen.getByText('/mi')).toBeInTheDocument();
  expect(save()).toBeDisabled();
});

it('saves a new pace per km', () => {
  renderWithClient(<GarminTreadmillPace providerId="p1" />);
  fireEvent.change(field(), { target: { value: '9:30' } });
  fireEvent.click(save());
  expect(mockSet.mock.calls[0][0]).toBeCloseTo(570 / 1.609344);
});

it('turns it off when the field is emptied', () => {
  renderWithClient(<GarminTreadmillPace providerId="p1" />);
  fireEvent.change(field(), { target: { value: '' } });
  fireEvent.click(save());
  expect(mockSet.mock.calls[0][0]).toBeNull();
});

it('refuses text that is not a pace', () => {
  renderWithClient(<GarminTreadmillPace providerId="p1" />);
  fireEvent.change(field(), { target: { value: '9:75' } });
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(save()).toBeDisabled();
});
