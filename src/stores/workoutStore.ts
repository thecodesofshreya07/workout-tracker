import { create } from 'zustand';

export interface LoggedSet {
  setNumber: number;
  reps: number;
  weightKg: number;
}

interface WorkoutState {
  activeSessionId: string | null;
  planDayId: string | null;
  workoutName: string;
  startedAt: string | null;
  setsByExercise: Record<string, LoggedSet[]>;
  startWorkout: (params: {
    sessionId: string;
    planDayId: string | null;
    workoutName: string;
    startedAt: string;
  }) => void;
  addSet: (exerciseName: string, reps: number, weightKg: number) => void;
  removeLastSet: (exerciseName: string) => void;
  resetWorkout: () => void;
}

export const useWorkoutStore = create<WorkoutState>((set) => ({
  activeSessionId: null,
  planDayId: null,
  workoutName: '',
  startedAt: null,
  setsByExercise: {},

  startWorkout: ({ sessionId, planDayId, workoutName, startedAt }) =>
    set({
      activeSessionId: sessionId,
      planDayId,
      workoutName,
      startedAt,
      setsByExercise: {},
    }),

  addSet: (exerciseName, reps, weightKg) =>
    set((state) => {
      const existing = state.setsByExercise[exerciseName] ?? [];
      const nextSet: LoggedSet = {
        setNumber: existing.length + 1,
        reps,
        weightKg,
      };
      return {
        setsByExercise: {
          ...state.setsByExercise,
          [exerciseName]: [...existing, nextSet],
        },
      };
    }),

  removeLastSet: (exerciseName) =>
    set((state) => {
      const existing = state.setsByExercise[exerciseName] ?? [];
      if (existing.length === 0) return state;
      return {
        setsByExercise: {
          ...state.setsByExercise,
          [exerciseName]: existing.slice(0, -1),
        },
      };
    }),

  resetWorkout: () =>
    set({
      activeSessionId: null,
      planDayId: null,
      workoutName: '',
      startedAt: null,
      setsByExercise: {},
    }),
}));
