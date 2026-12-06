import { describe, expect, it } from 'vitest';
import { calcTargets } from './targets';

describe('calcTargets', () => {
  it('male 30y 175cm 75kg moderate lose 0.5', () => {
    const t = calcTargets({ sex: 'male', age: 30, heightCm: 175, weightKg: 75, activity: 'moderate', goal: 'lose', paceKgPerWeek: 0.5, healthFlag: false });
    expect(t).toMatchObject({ bmr: 1699, tdee: 2633, calorieTarget: 2083, proteinG: 135, fatG: 58, carbsG: 255 });
  });
  it('female 28y 165cm 60kg light maintain', () => {
    const t = calcTargets({ sex: 'female', age: 28, heightCm: 165, weightKg: 60, activity: 'light', goal: 'maintain', paceKgPerWeek: 0, healthFlag: false });
    expect(t).toMatchObject({ bmr: 1330, tdee: 1829, calorieTarget: 1829 });
  });
  it('health flag forces maintenance', () => {
    const t = calcTargets({ sex: 'female', age: 28, heightCm: 165, weightKg: 60, activity: 'light', goal: 'lose', paceKgPerWeek: 0.75, healthFlag: true });
    expect(t.calorieTarget).toBe(t.tdee);
  });
  it('never goes below the floor', () => {
    const t = calcTargets({ sex: 'male', age: 60, heightCm: 150, weightKg: 45, activity: 'sedentary', goal: 'lose', paceKgPerWeek: 0.75, healthFlag: false });
    expect(t.calorieTarget).toBeGreaterThanOrEqual(1500);
  });
});
