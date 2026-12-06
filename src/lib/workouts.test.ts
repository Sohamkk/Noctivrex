import { describe, expect, it } from 'vitest';
import { estimateWorkoutCalories, recommendedSets, workoutPlans } from './workouts';

describe('workout guidance', () => {
  it('offers both bodyweight and gym options with safe, actionable cues', () => {
    expect(workoutPlans.filter((plan) => !plan.premium).map((plan) => plan.kind)).toEqual(['bodyweight', 'gym']);
    expect(workoutPlans.filter((plan) => plan.premium)).toHaveLength(3);
    expect(workoutPlans.every((plan) => plan.exercises.length >= 5)).toBe(true);
    expect(workoutPlans.every((plan) => plan.exercises.every((exercise) => exercise.coaching.length > 0))).toBe(true);
  });

  it('starts with fewer sets for lower activity levels', () => {
    expect(recommendedSets('sedentary')).toBe(2);
    expect(recommendedSets('light')).toBe(2);
    expect(recommendedSets('moderate')).toBe(3);
  });

  it('estimates session calories from weight, intensity, and duration', () => {
    expect(estimateWorkoutCalories(70, 4, 30)).toBe(147);
    expect(estimateWorkoutCalories(70, 4, 0)).toBe(0);
  });
});
