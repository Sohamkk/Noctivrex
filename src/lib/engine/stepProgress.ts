import { kcalFromManualSteps } from './activity';
import type { Sex } from './types';

export interface StepProgress {
  totalSteps: number;
  activitySteps: number;
  additionalSteps: number;
  additionalCalories: number;
}

export function calculateStepProgress(
  deviceSteps: number,
  activitySteps: number[],
  heightCm: number,
  sex: Sex,
  weightKg: number,
): StepProgress {
  const validSteps = (steps: number) => Number.isFinite(steps) ? Math.max(0, Math.floor(steps)) : 0;
  const activityTotal = activitySteps.reduce((total, steps) => total + validSteps(steps), 0);
  const deviceTotal = validSteps(deviceSteps);
  const additionalSteps = Math.max(0, deviceTotal - activityTotal);

  return {
    totalSteps: Math.max(deviceTotal, activityTotal),
    activitySteps: activityTotal,
    additionalSteps,
    additionalCalories: kcalFromManualSteps(additionalSteps, heightCm, sex, weightKg),
  };
}
