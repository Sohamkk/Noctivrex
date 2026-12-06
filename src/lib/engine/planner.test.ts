import { describe, expect, it } from 'vitest';
import { eligibleMeals, generateWeek, thinSlots } from './planner';
import type { DietType, Meal, Targets } from './types';

const catalog: Meal[] = [
  { id: 'b1', name: 'Oats', slot: 'breakfast', dietType: 'vegan', allergens: ['peanuts'], cuisine: 'Global', kcal: 420, proteinG: 18, carbsG: 61, fatG: 13 },
  { id: 'b2', name: 'Tofu scramble', slot: 'breakfast', dietType: 'vegan', allergens: ['soy'], cuisine: 'Global', kcal: 390, proteinG: 25, carbsG: 42, fatG: 12 },
  { id: 'b3', name: 'Chickpea pancakes', slot: 'breakfast', dietType: 'vegan', allergens: [], cuisine: 'Indian', kcal: 360, proteinG: 19, carbsG: 52, fatG: 8 },
  { id: 'l1', name: 'Lentil bowl', slot: 'lunch', dietType: 'vegan', allergens: [], cuisine: 'Global', kcal: 560, proteinG: 27, carbsG: 86, fatG: 11 },
  { id: 'l2', name: 'Tofu rice bowl', slot: 'lunch', dietType: 'vegan', allergens: ['soy'], cuisine: 'Asian', kcal: 590, proteinG: 30, carbsG: 78, fatG: 16 },
  { id: 'l3', name: 'Chickpea salad', slot: 'lunch', dietType: 'vegan', allergens: [], cuisine: 'Mediterranean', kcal: 520, proteinG: 20, carbsG: 66, fatG: 20 },
  { id: 'd1', name: 'Lentil curry', slot: 'dinner', dietType: 'vegan', allergens: [], cuisine: 'Indian', kcal: 610, proteinG: 28, carbsG: 94, fatG: 12 },
  { id: 'd2', name: 'Tofu stir-fry', slot: 'dinner', dietType: 'vegan', allergens: ['soy'], cuisine: 'Asian', kcal: 570, proteinG: 32, carbsG: 70, fatG: 16 },
  { id: 'd3', name: 'Bean chilli', slot: 'dinner', dietType: 'vegan', allergens: [], cuisine: 'Mexican', kcal: 600, proteinG: 27, carbsG: 91, fatG: 13 },
  { id: 's1', name: 'Roasted chickpeas', slot: 'snack', dietType: 'vegan', allergens: [], cuisine: 'Global', kcal: 210, proteinG: 11, carbsG: 32, fatG: 5 },
  { id: 's2', name: 'Soy yogurt', slot: 'snack', dietType: 'vegan', allergens: ['soy'], cuisine: 'Global', kcal: 230, proteinG: 15, carbsG: 27, fatG: 8 },
  { id: 's3', name: 'Hummus and pita', slot: 'snack', dietType: 'vegan', allergens: ['sesame', 'gluten'], cuisine: 'Mediterranean', kcal: 260, proteinG: 10, carbsG: 39, fatG: 8 },
];

const targets: Targets = {
  bmr: 1600,
  tdee: 2200,
  calorieTarget: 2200,
  proteinG: 110,
  carbsG: 250,
  fatG: 70,
  waterMl: 2500,
};

describe('weekly meal plans', () => {
  it('creates seven days with each requested meal slot available', () => {
    const prefs = { dietType: 'vegan' as DietType, allergies: [], cuisines: [], mealsPerDay: 5 as const };
    const eligible = eligibleMeals(catalog, prefs);
    const days = generateWeek(catalog, prefs, targets);

    expect(thinSlots(eligible, prefs.mealsPerDay)).toEqual([]);
    expect(days).toHaveLength(7);
    expect(days.every((day) => day.length === 5)).toBe(true);
  });

  it('excludes meals containing user-selected allergens', () => {
    const eligible = eligibleMeals(catalog, {
      dietType: 'vegan',
      allergies: ['soy', 'peanuts'],
      cuisines: [],
      mealsPerDay: 3,
    });

    expect(eligible.map((meal) => meal.id)).not.toContain('b1');
    expect(eligible.map((meal) => meal.id)).not.toContain('b2');
  });
});
