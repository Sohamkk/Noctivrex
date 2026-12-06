import { describe, expect, it } from 'vitest';
import { calculateStepProgress } from './stepProgress';

describe('calculateStepProgress', () => {
  it('uses the higher of device and activity steps without adding overlapping totals', () => {
    expect(calculateStepProgress(8000, [2500, 1000], 175, 'male', 75)).toMatchObject({
      totalSteps: 8000,
      activitySteps: 3500,
      additionalSteps: 4500,
    });
  });

  it('shows activity steps when no device total has been entered', () => {
    expect(calculateStepProgress(0, [2500], 175, 'male', 75)).toMatchObject({
      totalSteps: 2500,
      activitySteps: 2500,
      additionalSteps: 0,
      additionalCalories: 0,
    });
  });

  it('estimates calories only for device steps not already counted in activities', () => {
    const withActivity = calculateStepProgress(8000, [3000], 175, 'male', 75);
    const withoutActivity = calculateStepProgress(5000, [], 175, 'male', 75);

    expect(withActivity.additionalCalories).toBeCloseTo(withoutActivity.additionalCalories);
    expect(withActivity.additionalCalories).toBeGreaterThan(0);
  });
});
