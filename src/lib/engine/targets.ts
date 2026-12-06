import type { ActivityLevel, Sex, TargetInput, Targets } from './types';

const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9,
};
const SEX_OFFSET: Record<Sex, number> = { male: 5, female: -161, other: -78 };
const FLOOR: Record<Sex, number> = { male: 1500, female: 1200, other: 1200 };
const PROTEIN_PER_KG = { lose: 1.8, maintain: 1.4, gain: 1.6 } as const;

export function calcBmr(sex: Sex, kg: number, cm: number, age: number): number {
  return Math.round(10 * kg + 6.25 * cm - 5 * age + SEX_OFFSET[sex]);
}

export function calcTdee(bmr: number, activity: ActivityLevel): number {
  return Math.round(bmr * ACTIVITY_FACTOR[activity]);
}

/** Calorie target after goal adjustment, 25% deficit cap and sex-based floor. */
export function calcCalorieTarget(input: TargetInput, tdee: number): number {
  const { goal, paceKgPerWeek, healthFlag, sex } = input;
  if (healthFlag || goal === 'maintain') return tdee;
  const delta = paceKgPerWeek * 1100;
  if (goal === 'gain') return Math.round(tdee + delta);
  const cappedDeficit = Math.min(delta, tdee * 0.25);
  return Math.round(Math.max(tdee - cappedDeficit, FLOOR[sex]));
}

export function calcTargets(input: TargetInput): Targets {
  const bmr = calcBmr(input.sex, input.weightKg, input.heightCm, input.age);
  const tdee = calcTdee(bmr, input.activity);
  const calorieTarget = calcCalorieTarget(input, tdee);
  const proteinG = Math.round(PROTEIN_PER_KG[input.goal] * input.weightKg);
  const fatG = Math.round((calorieTarget * 0.25) / 9);
  const carbsG = Math.max(100, Math.round((calorieTarget - proteinG * 4 - fatG * 9) / 4));
  return { bmr, tdee, calorieTarget, proteinG, carbsG, fatG, waterMl: Math.round(35 * input.weightKg) };
}

export const bmi = (kg: number, cm: number): number => kg / (cm / 100) ** 2;

/** Weekly check-in: propose +/-150 kcal when the trend misses goal pace by more than 0.25 kg/week. */
export function proposeAdjustment(
  weeklyChangeKg: number, goalChangeKgPerWeek: number, current: number, sex: Sex,
): number | null {
  const diff = weeklyChangeKg - goalChangeKgPerWeek;
  if (Math.abs(diff) <= 0.25) return null;
  return Math.max(current + (diff > 0 ? -150 : 150), FLOOR[sex]);
}
