import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import NextWorkoutCard from '../../src/components/dashboard/cards/nextWorkout/NextWorkoutCard';
import { useActiveWorkoutPlans } from '../../src/hooks/useActiveWorkoutPlan';

const mockStart = jest.fn();
jest.mock('../../src/hooks/useStartPlanAssignment', () => ({
  useStartPlanAssignment: () => mockStart,
}));
jest.mock('../../src/hooks/useActiveWorkoutPlan', () => ({
  useActiveWorkoutPlans: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
}));
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => ({ fetchQuery: jest.fn() }),
}));
jest.mock('../../src/hooks/useDeviceClock', () => ({
  useToday: () => '2026-12-28',
}));
jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: undefined }),
}));
jest.mock('../../src/services/runProgramService', () => ({
  useRunProgram: () => ({ enabled: false }),
}));

const mockPlan = {
  id: 7,
  plan_name: 'Rotation',
  schedule_type: 'sequential',
  assignments: [
    { id: 1, session_index: 2, day_of_week: null },
    { id: 2, session_index: 2, day_of_week: null },
  ],
};
const left = mockPlan.assignments[1];
jest.mock('../../src/hooks/useWorkoutPlans', () => ({
  useWorkoutPlans: () => ({ workoutPlans: [mockPlan] }),
}));
jest.mock('../../src/hooks/useTrainingCalendar', () => ({
  useTrainingCalendar: () => ({
    data: {
      today: '2026-12-28',
      planned: [
        {
          id: 'workoutPlan:7:2026-12-28:2',
          day: '2026-12-28',
          sport: 'strength',
          label: 'Day B',
          source: 'workoutPlan',
          programId: null,
          workoutNumber: null,
          plannedMinutes: 30,
          plannedLoad: 30,
          status: 'upcoming',
          completedMinutes: 0,
          completedLoad: 0,
          entryIds: [],
        },
      ],
      completed: [],
    },
    isLoading: false,
    isError: false,
  }),
}));

const renderCard = () =>
  render(
    <NextWorkoutCard
      instanceId="next"
      date="2026-12-28"
      size={{ columnSpan: 4, rowSpan: 2 }}
      isConnected
      settings={{ showTitle: true, sport: 'all', completedSessions: true }}
    />
  );

describe('NextWorkoutCard', () => {
  beforeEach(() => mockStart.mockClear());

  it('starts only what is still to do in a rotating session', () => {
    jest.mocked(useActiveWorkoutPlans).mockReturnValue({
      plans: [{ ...mockPlan, next_assignments: [left] }],
    } as unknown as ReturnType<typeof useActiveWorkoutPlans>);
    renderCard();
    fireEvent.press(screen.getByText('Start workout'));
    expect(mockStart).toHaveBeenCalledWith(mockPlan, left, [], [left]);
  });

  it('does not offer a start until it knows what is left', () => {
    jest.mocked(useActiveWorkoutPlans).mockReturnValue({
      plans: [],
    } as unknown as ReturnType<typeof useActiveWorkoutPlans>);
    renderCard();
    expect(screen.queryByText('Start workout')).toBeNull();
    expect(screen.getByText('View workout plan')).toBeTruthy();
  });
});
