import AsyncStorage from '@react-native-async-storage/async-storage';

export interface MetEntry {
  key: string;
  label: string;
  met: number;
}

export const DEFAULT_MET_TABLE: MetEntry[] = [
  { key: 'weight_training', label: 'Weight Training', met: 5.0 },
  { key: 'cardio', label: 'Cardio', met: 7.0 },
  { key: 'walking', label: 'Walking', met: 3.5 },
  { key: 'hiit', label: 'HIIT', met: 8.0 },
  { key: 'mobility', label: 'Mobility / Yoga', met: 2.5 },
];

const MET_STORAGE_KEY = 'workout_tracker_met_table_v1';

export async function loadMetTable(): Promise<MetEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(MET_STORAGE_KEY);
    if (!raw) return DEFAULT_MET_TABLE;
    const parsed = JSON.parse(raw) as MetEntry[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_MET_TABLE;
  } catch {
    return DEFAULT_MET_TABLE;
  }
}

export async function saveMetTable(entries: MetEntry[]): Promise<void> {
  await AsyncStorage.setItem(MET_STORAGE_KEY, JSON.stringify(entries));
}

export function estimateCaloriesBurnt(
  met: number,
  weightKg: number,
  durationSeconds: number
): number {
  const hours = Math.max(0, durationSeconds) / 3600;
  return Math.round(met * weightKg * hours);
}
