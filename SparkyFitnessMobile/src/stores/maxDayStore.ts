import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Attempt, AttemptStyle } from '@workspace/shared';

export type MaxDayUnit = 'kg' | 'lbs';

export interface MaxDayLift {
  exerciseId: string;
  name: string;
  equipment: string[];
  /** In the day's unit; null until known or typed. */
  expectedMax: number | null;
  /** The set the expected max came from, in kg. */
  from: { weightKg: number; reps: number; date: string } | null;
  attempts: Attempt[];
  /** Stopped after a miss. */
  stopped: boolean;
  /** The weight typed over the suggestion for the next attempt. */
  override: number | null;
}

/** A max day in progress. */
export interface MaxDay {
  /** The session id, so a repeated save does not make a second workout. */
  id: string;
  unit: MaxDayUnit;
  style: AttemptStyle;
  started: boolean;
  lifts: MaxDayLift[];
  current: number;
  restSec: number;
  restEndsAt: number | null;
  /** Meet day: when the next attempt must be handed in by. */
  handInBy: number | null;
}

interface MaxDayState {
  day: MaxDay | null;
  setDay: (day: MaxDay) => void;
  update: (change: (day: MaxDay) => MaxDay) => void;
  clear: () => void;
}

/** Kept on this device so closing the app mid-meet loses no attempt. */
export const useMaxDayStore = create<MaxDayState>()(
  persist(
    (set) => ({
      day: null,
      setDay: (day) => set({ day }),
      update: (change) =>
        set((state) => (state.day ? { day: change(state.day) } : state)),
      clear: () => set({ day: null }),
    }),
    {
      name: '@SparkyFitness/max-day',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      partialize: (state) => ({ day: state.day }),
    }
  )
);
