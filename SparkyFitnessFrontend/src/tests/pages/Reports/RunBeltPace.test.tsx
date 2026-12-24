import { fireEvent, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { renderWithClient } from '@/tests/test-utils';
import { RunBeltPace } from '@/pages/Reports/RunBeltPace';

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
  usePreferences: () => ({ distanceUnit: 'km' }),
}));
const mockPace = jest.fn();
const mockSet = jest.fn();
jest.mock('@/hooks/Settings/useGarminTreadmillPace', () => ({
  useRunTreadmillPace: () => mockPace(),
  useSetRunTreadmillPaceMutation: () => ({ mutate: mockSet, isPending: false }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockActingOnBehalf = false;
  mockPace.mockReturnValue({ data: { available: true, secPerKm: 360 } });
});

it('shows nothing for another activity or while acting on behalf', () => {
  mockPace.mockReturnValue({ data: { available: false, secPerKm: null } });
  expect(
    renderWithClient(<RunBeltPace entryId="a" />).container
  ).toBeEmptyDOMElement();
  mockActingOnBehalf = true;
  mockPace.mockReturnValue({ data: { available: true, secPerKm: 360 } });
  expect(
    renderWithClient(<RunBeltPace entryId="a" />).container
  ).toBeEmptyDOMElement();
});

it('saves another pace for the run, or none', () => {
  renderWithClient(<RunBeltPace entryId="a" />);
  const field = screen.getByLabelText('Belt pace of this run');
  const save = screen.getByRole('button', { name: 'Save' });
  expect(field).toHaveValue('6:00');
  expect(save).toBeDisabled();
  fireEvent.change(field, { target: { value: '7:30' } });
  fireEvent.click(save);
  expect(mockSet.mock.calls[0][0]).toBe(450);
  fireEvent.change(field, { target: { value: '' } });
  fireEvent.click(save);
  expect(mockSet.mock.calls[1][0]).toBeNull();
});
