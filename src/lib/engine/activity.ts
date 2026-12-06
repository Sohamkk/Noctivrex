import type { Sex } from './types';

const WALK_STRIDE: Record<Sex, number> = { male: 0.415, female: 0.413, other: 0.414 };

export const strideM = (heightCm: number, sex: Sex, type: 'walk' | 'run') =>
  (heightCm / 100) * (type === 'run' ? 0.65 : WALK_STRIDE[sex]);

export const stepsFromDistance = (distanceM: number, heightCm: number, sex: Sex, type: 'walk' | 'run') =>
  Math.round(distanceM / strideM(heightCm, sex, type));

/** distance_km * weight_kg * factor. Always display with the label "Estimate". */
export const kcalBurned = (distanceM: number, weightKg: number, type: 'walk' | 'run') =>
  (distanceM / 1000) * weightKg * (type === 'run' ? 1.0 : 0.75);

export const kcalFromManualSteps = (steps: number, heightCm: number, sex: Sex, weightKg: number) =>
  kcalBurned(steps * strideM(heightCm, sex, 'walk'), weightKg, 'walk');

export const dailyBudget = (target: number, eatBackPercent: number, burned: number) =>
  Math.round(target + (eatBackPercent / 100) * burned);

export function haversineM(a: [number, number], b: [number, number]): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** Accept a GPS fix only if accuracy is 30 m or better and implied speed is at most 12 m/s. */
export function acceptPoint(accuracyM: number, distanceM: number, seconds: number): boolean {
  if (accuracyM > 30) return false;
  return seconds <= 0 || distanceM / seconds <= 12;
}
