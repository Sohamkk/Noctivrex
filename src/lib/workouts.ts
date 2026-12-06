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
  premium?: boolean;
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
  {
    id: 'bodyweight-lower-body',
    kind: 'bodyweight',
    premium: true,
    title: 'Lower-body control',
    description: 'A focused lower-body session using bodyweight and stable support.',
    met: 4,
    exercises: [
      { id: 'supported-squat', name: 'Supported squat', prescription: '8–12 reps', coaching: 'Use a chair or counter for balance and stay within a comfortable range.' },
      { id: 'reverse-lunge', name: 'Supported reverse lunge', prescription: '6–10 each side', coaching: 'Hold a stable support and take a short step back with control.' },
      { id: 'single-leg-bridge', name: 'Marching glute bridge', prescription: '6–10 each side', coaching: 'Keep your hips level and use the two-foot bridge if this feels unstable.' },
      { id: 'side-lying-leg-raise', name: 'Side-lying leg raise', prescription: '10–15 each side', coaching: 'Move slowly without rolling your hips forward.' },
      { id: 'standing-calf-raise', name: 'Standing calf raise', prescription: '12–18 reps', coaching: 'Hold a stable support and lower your heels slowly.' },
    ],
  },
  {
    id: 'gym-upper-body',
    kind: 'gym',
    premium: true,
    title: 'Upper-body strength',
    description: 'A measured push-and-pull session with machines and light dumbbells.',
    met: 5,
    exercises: [
      { id: 'lat-pulldown', name: 'Lat pulldown', prescription: '8–12 reps', coaching: 'Pull smoothly toward your upper chest and avoid leaning back.' },
      { id: 'incline-chest-press', name: 'Incline chest press', prescription: '8–12 reps', coaching: 'Start light and keep your shoulders relaxed against the pad.' },
      { id: 'cable-row', name: 'Seated cable row', prescription: '8–12 reps', coaching: 'Keep your torso tall and return the handle with control.' },
      { id: 'dumbbell-shoulder-raise', name: 'Dumbbell lateral raise', prescription: '8–12 reps', coaching: 'Use very light weights and stop below shoulder height.' },
      { id: 'cable-triceps', name: 'Cable triceps press', prescription: '8–12 reps', coaching: 'Keep your elbows close to your sides and move without swinging.' },
    ],
  },
  {
    id: 'bodyweight-mobility-core',
    kind: 'bodyweight',
    premium: true,
    title: 'Mobility and core',
    description: 'A gentle, low-impact session for steady movement and trunk control.',
    met: 3.2,
    exercises: [
      { id: 'cat-cow', name: 'Cat-cow', prescription: '6–10 slow cycles', coaching: 'Move gently through a comfortable range; avoid forcing your back.' },
      { id: 'dead-bug-hold', name: 'Dead bug', prescription: '6–10 each side', coaching: 'Move one limb at a time if keeping your back comfortable is difficult.' },
      { id: 'bird-dog-hold', name: 'Bird dog', prescription: '6–8 each side', coaching: 'Reach long without arching your lower back.' },
      { id: 'wall-slide', name: 'Wall slide', prescription: '8–12 reps', coaching: 'Keep the movement comfortable and do not force your shoulders overhead.' },
      { id: 'box-breathing', name: 'Slow breathing', prescription: '5 calm breaths', coaching: 'Sit or lie comfortably and breathe without holding your breath.' },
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
