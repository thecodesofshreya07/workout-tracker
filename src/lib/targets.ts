export type Sex = 'male' | 'female';
export type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'very_active';
export type Goal = 'weight_loss' | 'maintenance';

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Sedentary (desk job, little exercise)',
  light: 'Light (1-3 days/week)',
  moderate: 'Moderate (3-5 days/week)',
  active: 'Active (6-7 days/week)',
  very_active: 'Very active (physical job or 2x/day)',
};

export interface TargetInput {
  age: number;
  sex: Sex;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  calorieDeficit: number;
}

export interface TargetResult {
  bmr: number;
  maintenanceCalories: number;
  targetCalories: number;
  floorCalories: number;
  isBelowFloor: boolean;
  defaultProteinG: number;
}

/**
 * Computes BMR using Mifflin-St Jeor, maintenance calories, and target calories
 * with a sensible lower floor warning (1200 kcal female, 1500 kcal male).
 */
export function calculateTargets(input: TargetInput): TargetResult {
  const base = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age;
  const bmr = Math.round(input.sex === 'male' ? base + 5 : base - 161);
  const maintenanceCalories = Math.round(
    bmr * ACTIVITY_MULTIPLIERS[input.activityLevel]
  );

  const deficit = input.goal === 'weight_loss' ? Math.max(0, input.calorieDeficit) : 0;
  const targetCalories = Math.round(maintenanceCalories - deficit);
  const floorCalories = input.sex === 'male' ? 1500 : 1200;

  const proteinMultiplier = input.goal === 'weight_loss' ? 2.0 : 1.6;

  return {
    bmr,
    maintenanceCalories,
    targetCalories,
    floorCalories,
    isBelowFloor: targetCalories < floorCalories,
    defaultProteinG: Math.round(input.weightKg * proteinMultiplier),
  };
}
