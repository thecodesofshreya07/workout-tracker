import { getCache, setCache } from './offlineDb';

export interface SectionExercise {
  id: string;
  name: string;
  targetReps: number;
  unit?: 'reps' | 'seconds';
}

export type RoutineSectionKind = 'warmup' | 'cooldown';

const CACHE_KEYS: Record<RoutineSectionKind, string> = {
  warmup: 'warmup_plan_by_day',
  cooldown: 'cooldown_plan_by_day',
};

export function loadDaySection(
  kind: RoutineSectionKind,
  dayOfWeek: number
): SectionExercise[] {
  const all = getCache<Record<string, SectionExercise[]>>(CACHE_KEYS[kind]) ?? {};
  return all[String(dayOfWeek)] ?? [];
}

export function saveDaySection(
  kind: RoutineSectionKind,
  dayOfWeek: number,
  exercises: SectionExercise[]
): void {
  const all = getCache<Record<string, SectionExercise[]>>(CACHE_KEYS[kind]) ?? {};
  all[String(dayOfWeek)] = exercises;
  setCache(CACHE_KEYS[kind], all);
}
