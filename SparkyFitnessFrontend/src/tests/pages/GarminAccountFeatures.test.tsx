import { fireEvent, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { Race } from '@workspace/shared';
import { renderWithClient } from '@/tests/test-utils';
import { GarminOneRepMaxPush } from '@/pages/Settings/GarminOneRepMaxPush';
import { MultiDayActivitiesCard } from '@/pages/Reports/MultiDayActivitiesCard';
import { RaceGarminCourse } from '@/pages/Reports/Races/RaceGarminCourse';

jest.mock('react-i18next', () =>
  jest.requireActual('@/tests/mocks/reactI18next')
);
let mockActingOnBehalf = false;
jest.mock('@/contexts/ActiveUserContext', () => ({
  useActiveUser: () => ({ isActingOnBehalf: mockActingOnBehalf }),
}));
jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({
    distanceUnit: 'miles',
    formatDate: (day: string) => day,
  }),
}));
let mockLinked = true;
jest.mock('@/hooks/Integrations/useGarminWorkoutPush', () => ({
  useGarminLinked: () => mockLinked,
}));
const mockUpdate = jest.fn();
jest.mock('@/hooks/Reports/useRaces', () => ({
  useRaceMutations: () => ({ update: { mutate: mockUpdate } }),
}));
const mockPush = jest.fn();
const mockPushState = jest.fn();
const mockCourses = jest.fn();
const mockFeatures = jest.fn();
const mockTrips = jest.fn();
jest.mock('@/hooks/Integrations/useGarminAccount', () => ({
  usePushOneRepMaxesMutation: () => ({ mutate: mockPush, ...mockPushState() }),
  useGarminCourses: () => mockCourses(),
  useGarminCourseFeatures: () => mockFeatures(),
  useGarminMultiDayActivities: () => mockTrips(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockActingOnBehalf = false;
  mockLinked = true;
  mockPushState.mockReturnValue({});
  mockCourses.mockReturnValue({});
  mockFeatures.mockReturnValue({});
  mockTrips.mockReturnValue({});
});

const race = (garmin_course_id: number | null) =>
  ({ id: 'r1', garmin_course_id }) as Race;

describe('one-rep max send', () => {
  it('sends and says how it went', () => {
    mockPushState.mockReturnValue({
      data: { sent: ['Squat'], kept: [], not_on_garmin: ['Sled', 'Curl'] },
    });
    renderWithClient(<GarminOneRepMaxPush />);
    fireEvent.click(screen.getByRole('button', { name: 'Send one-rep maxes' }));
    expect(mockPush).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 sent, 0 left as they are, 2 not on Garmin'
    );
  });

  it('is hidden while acting on behalf of someone', () => {
    mockActingOnBehalf = true;
    const { container } = renderWithClient(<GarminOneRepMaxPush />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('race course', () => {
  it('saves the course picked', () => {
    mockCourses.mockReturnValue({
      data: { courses: [{ id: 7, name: 'City 10K', distance_km: null }] },
    });
    renderWithClient(<RaceGarminCourse race={race(null)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Choose course' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '7' } });
    expect(mockUpdate).toHaveBeenCalledWith(
      { id: 'r1', body: { garmin_course_id: 7 } },
      expect.anything()
    );
  });

  it('tells what Garmin left out from what it has none of', () => {
    mockFeatures.mockReturnValue({
      data: {
        climbs: null,
        hazards: [{ type: 'LOOSE_DOG', at_km: 1.609344 }],
        unpaved: [],
        busy: null,
      },
    });
    renderWithClient(<RaceGarminCourse race={race(7)} />);
    expect(screen.getByText('1 · Loose dog at 1 mi')).toBeInTheDocument();
    expect(screen.getAllByText('not given by Garmin')).toHaveLength(2);
    expect(screen.getByText('none reported')).toBeInTheDocument();
  });

  it('is hidden without a Garmin sign-in', () => {
    mockLinked = false;
    const { container } = renderWithClient(<RaceGarminCourse race={race(7)} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('multi-day activities', () => {
  const trip = {
    id: 'm',
    name: 'Trek',
    start_date: '2026-11-29',
    end_date: '2026-12-03',
    activity_count: 2,
    duration_minutes: 120,
    distance_km: 16.09344,
    elevation_gain_m: 100,
  };
  it('shows the totals in the units of the person', () => {
    mockTrips.mockReturnValue({ data: { activities: [trip] } });
    renderWithClient(<MultiDayActivitiesCard />);
    expect(screen.getByText('10 mi · 2:00:00 · 328 ft up')).toBeInTheDocument();
  });

  it('leaves out totals Garmin did not give, and shows no empty card', () => {
    mockTrips.mockReturnValue({
      data: {
        activities: [
          {
            ...trip,
            duration_minutes: null,
            distance_km: null,
            elevation_gain_m: null,
          },
        ],
      },
    });
    const { unmount } = renderWithClient(<MultiDayActivitiesCard />);
    expect(screen.queryByText(/ mi|ft up/)).not.toBeInTheDocument();
    unmount();
    mockTrips.mockReturnValue({ data: { activities: [] } });
    const { container } = renderWithClient(<MultiDayActivitiesCard />);
    expect(container).toBeEmptyDOMElement();
  });
});
