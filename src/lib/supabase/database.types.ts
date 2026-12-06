import type { ActivityLevel, Goal, Sex, Slot } from '../engine/types';

type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type ProfileRow = {
  id: string;
  display_name: string | null;
  sex: Sex | null;
  date_of_birth: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  goal: Goal | null;
  goal_weight_kg: number | null;
  pace_kg_per_week: number | null;
  activity_level: ActivityLevel | null;
  eat_back_percent: number | null;
  daily_step_goal: number | null;
  health_flag: boolean | null;
  onboarding_completed: boolean | null;
  created_at: string | null;
};

type TargetRow = {
  id: string;
  user_id: string;
  effective_from: string;
  bmr: number | null;
  tdee: number | null;
  calorie_target: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  water_ml: number | null;
  created_at: string | null;
};

type WeightLogRow = {
  id: string;
  user_id: string;
  logged_on: string;
  weight_kg: number;
};

type StepLogRow = {
  id: string;
  user_id: string;
  logged_on: string;
  manual_steps: number;
};

type ActivityRow = {
  id: string;
  user_id: string;
  type: 'walk' | 'run';
  source: 'gps' | 'strava' | 'manual';
  started_at: string;
  duration_s: number | null;
  distance_m: number | null;
  steps: number | null;
  kcal: number | null;
  route: unknown;
  external_id: string | null;
};

type FoodLogRow = {
  id: string;
  user_id: string;
  logged_on: string;
  meal_slot: Slot;
  food_name: string;
  source: 'usda' | 'off' | 'custom' | 'plan' | null;
  external_id: string | null;
  quantity_g: number | null;
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  created_at: string | null;
};

type WorkoutLogRow = {
  id: string;
  user_id: string;
  workout_type: 'bodyweight' | 'gym';
  workout_name: string;
  duration_minutes: number;
  kcal_estimate: number;
  completed_at: string;
};

type MealRow = {
  id: string;
  name: string;
  slot: Slot;
  diet_type: 'vegan' | 'vegetarian' | 'eggetarian' | 'pescatarian' | 'non_veg';
  allergens: string[] | null;
  cuisine: string | null;
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  serving_desc: string | null;
  ingredients: Json | null;
  prep_minutes: number | null;
};

type MealPlanRow = {
  id: string;
  user_id: string;
  week_start: string;
  target_snapshot: Json | null;
  created_at: string | null;
};

type MealPlanItemRow = {
  id: string;
  plan_id: string;
  user_id: string;
  plan_date: string;
  slot: string;
  meal_id: string | null;
  servings: number | null;
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  eaten: boolean | null;
  swapped_from: string | null;
};

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: Table<ProfileRow, Partial<ProfileRow> & Pick<ProfileRow, 'id'>, Partial<ProfileRow>>;
      targets: Table<TargetRow, Partial<TargetRow> & Pick<TargetRow, 'user_id' | 'effective_from'>, Partial<TargetRow>>;
      weight_logs: Table<WeightLogRow, Partial<WeightLogRow> & Pick<WeightLogRow, 'user_id' | 'logged_on' | 'weight_kg'>, Partial<WeightLogRow>>;
      step_logs: Table<StepLogRow, Partial<StepLogRow> & Pick<StepLogRow, 'user_id' | 'logged_on'>, Partial<StepLogRow>>;
      activities: Table<ActivityRow, Partial<ActivityRow> & Pick<ActivityRow, 'user_id' | 'type' | 'source' | 'started_at'>, Partial<ActivityRow>>;
      food_logs: Table<FoodLogRow, Partial<FoodLogRow> & Pick<FoodLogRow, 'user_id' | 'logged_on' | 'meal_slot' | 'food_name'>, Partial<FoodLogRow>>;
      workout_logs: Table<WorkoutLogRow, Partial<WorkoutLogRow> & Pick<WorkoutLogRow, 'user_id' | 'workout_type' | 'workout_name' | 'duration_minutes'>, Partial<WorkoutLogRow>>;
      meals: Table<MealRow, Partial<MealRow> & Pick<MealRow, 'name' | 'slot' | 'diet_type'>, Partial<MealRow>>;
      meal_plans: Table<MealPlanRow, Partial<MealPlanRow> & Pick<MealPlanRow, 'user_id' | 'week_start'>, Partial<MealPlanRow>>;
      meal_plan_items: Table<MealPlanItemRow, Partial<MealPlanItemRow> & Pick<MealPlanItemRow, 'plan_id' | 'user_id' | 'plan_date' | 'slot'>, Partial<MealPlanItemRow>>;
    };
    Views: { [_ in never]: never };
    Functions: {
      save_meal_plan: {
        Args: { p_week_start: string; p_target_snapshot: Json; p_items: Json };
        Returns: string;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
}
