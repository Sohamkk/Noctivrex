import { z } from 'zod';
import { bmi } from './targets';

export function ageFromDob(dob: string, now = new Date()): number {
  const d = new Date(dob);
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
  return age;
}

export const profileSchema = z
  .object({
    sex: z.enum(['male', 'female', 'other']),
    dateOfBirth: z.string().refine((d) => ageFromDob(d) >= 18, 'Noctivrex is for adults 18 and over'),
    heightCm: z.number().min(120).max(230),
    weightKg: z.number().min(30).max(250),
    goal: z.enum(['lose', 'maintain', 'gain']),
    goalWeightKg: z.number().min(30).max(250).optional(),
    paceKgPerWeek: z.number().default(0),
    acceptedTerms: z.literal(true),
  })
  .superRefine((v, ctx) => {
    if (bmi(v.weightKg, v.heightCm) < 16)
      ctx.addIssue({ code: 'custom', path: ['weightKg'], message: 'Please speak to a doctor before starting a plan.' });
    if (v.goal === 'lose' && v.goalWeightKg && bmi(v.goalWeightKg, v.heightCm) < 18.5)
      ctx.addIssue({ code: 'custom', path: ['goalWeightKg'], message: 'Goal weight must keep BMI at 18.5 or above.' });
  });
