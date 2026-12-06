export type Sex = 'male' | 'female' | 'other';
export type Goal = 'lose' | 'maintain' | 'gain';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type DietType = 'vegan' | 'vegetarian' | 'eggetarian' | 'pescatarian' | 'non_veg';
export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface TargetInput {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: Goal;
  paceKgPerWeek: number;
  healthFlag: boolean;
}

export interface Targets {
  bmr: number;
  tdee: number;
  calorieTarget: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  waterMl: number;
}

export interface Meal {
  id: string;
  name: string;
  slot: Slot;
  dietType: DietType;
  allergens: string[];
  cuisine: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface PlanItem {
  slot: Slot;
  mealId: string;
  servings: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}
