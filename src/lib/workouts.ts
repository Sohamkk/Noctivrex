import type { ActivityLevel } from './engine/types';

export type WorkoutKind = 'bodyweight' | 'gym';

export interface WorkoutExercise {
  id: string;
  name: string;
  prescription: string;
  coaching: string;
}

export interface WorkoutPlan {
  id: string;
  kind: WorkoutKind;
  title: string;
  description: string;
  met: number;
  exercises: WorkoutExercise[];
}

export const workoutPlans: WorkoutPlan[] = [
  {
    id: 'bodyweight-full-body',
    kind: 'bodyweight',
    title: 'Full-body foundations',
    description: 'A balanced, low-equipment session for building a steady routine.',
    met: 4,
    exercises: [
      { id: 'chair-squat', name: 'Chair squat', prescription: '8–12 reps', coaching: 'Sit back toward a chair, then stand with control.' },
      { id: 'incline-push-up', name: 'Incline push-up', prescription: '6–12 reps', coaching: 'Use a stable wall or counter and keep your body in a straight line.' },
      { id: 'glute-bridge', name: 'Glute bridge', prescription: '10–15 reps', coaching: 'Lift your hips gently; stop if your lower back feels uncomfortable.' },
      { id: 'bird-dog', name: 'Bird dog', prescription: '6–10 each side', coaching: 'Reach opposite arm and leg while keeping your trunk steady.' },
      { id: 'calf-raise', name: 'Calf raise', prescription: '10–15 reps', coaching: 'Hold a stable support and rise onto your toes slowly.' },
    ],
  },
  {
    id: 'gym-full-body',
    kind: 'gym',
    title: 'Full-body strength',
    description: 'A simple machine-and-dumbbell circuit for the whole body.',
    met: 5,
    exercises: [
      { id: 'leg-press', name: 'Leg press', prescription: '8–12 reps', coaching: 'Use a comfortable range and keep your knees tracking with your toes.' },
      { id: 'chest-press', name: 'Chest press', prescription: '8–12 reps', coaching: 'Choose a light starting load and keep your shoulders relaxed.' },
      { id: 'seated-row', name: 'Seated row', prescription: '8–12 reps', coaching: 'Pull smoothly and avoid rounding your back.' },
      { id: 'dumbbell-hinge', name: 'Dumbbell hip hinge', prescription: '8–12 reps', coaching: 'Keep the weights close and hinge only as far as feels comfortable.' },
      { id: 'dead-bug', name: 'Dead bug', prescription: '6–10 each side', coaching: 'Move slowly and keep your back comfortable against the mat.' },
    ],
  },
];

export function recommendedSets(activity: ActivityLevel): number {
  return activity === 'sedentary' || activity === 'light' ? 2 : 3;
}

export function estimateWorkoutCalories(weightKg: number, met: number, durationMinutes: number): number {
  if (![weightKg, met, durationMinutes].every(Number.isFinite) ||
      weightKg <= 0 || met <= 0 || durationMinutes <= 0) return 0;
  return Math.round((met * 3.5 * weightKg * durationMinutes) / 200);
}
