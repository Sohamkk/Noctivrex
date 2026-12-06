import type { DietType, Meal, PlanItem, Slot, Targets } from './types';

const ALLOWED: Record<DietType, DietType[]> = {
  vegan: ['vegan'],
  vegetarian: ['vegan', 'vegetarian'],
  eggetarian: ['vegan', 'vegetarian', 'eggetarian'],
  pescatarian: ['vegan', 'vegetarian', 'pescatarian'],
  non_veg: ['vegan', 'vegetarian', 'eggetarian', 'pescatarian', 'non_veg'],
};

const SPLITS: Record<3 | 4 | 5, [Slot, number][]> = {
  3: [['breakfast', 0.3], ['lunch', 0.35], ['dinner', 0.35]],
  4: [['breakfast', 0.25], ['lunch', 0.3], ['snack', 0.15], ['dinner', 0.3]],
  5: [['breakfast', 0.25], ['snack', 0.1], ['lunch', 0.3], ['snack', 0.1], ['dinner', 0.25]],
};

export interface PlanPrefs {
  dietType: DietType;
  allergies: string[];
  cuisines: string[];
  mealsPerDay: 3 | 4 | 5;
}

export function eligibleMeals(meals: Meal[], prefs: PlanPrefs): Meal[] {
  const diets = ALLOWED[prefs.dietType];
  return meals.filter((m) => diets.includes(m.dietType) && !m.allergens.some((a) => prefs.allergies.includes(a)));
}

/** Slots with fewer than 3 eligible meals. Empty means the pool is fine. */
export function thinSlots(pool: Meal[], mealsPerDay: 3 | 4 | 5): Slot[] {
  const slots = [...new Set(SPLITS[mealsPerDay].map(([s]) => s))];
  return slots.filter((s) => pool.filter((m) => m.slot === s).length < 3);
}

const snapServings = (s: number) => Math.min(2, Math.max(0.5, Math.round(s * 4) / 4));

function scaled(meal: Meal, servings: number): PlanItem {
  return {
    slot: meal.slot, mealId: meal.id, servings,
    kcal: Math.round(meal.kcal * servings),
    proteinG: Math.round(meal.proteinG * servings),
    carbsG: Math.round(meal.carbsG * servings),
    fatG: Math.round(meal.fatG * servings),
  };
}

function pickForSlot(
  pool: Meal[], slot: Slot, slotKcal: number, slotProtein: number,
  recent: Set<string>, cuisines: string[], rng: () => number,
): PlanItem | null {
  const top = pool
    .filter((m) => m.slot === slot)
    .map((m) => {
      const item = scaled(m, snapServings(slotKcal / m.kcal));
      const score =
        Math.abs(item.kcal - slotKcal) / slotKcal +
        (2 * Math.abs(item.proteinG - slotProtein)) / slotProtein +
        (recent.has(m.id) ? 0.5 : 0) -
        (cuisines.includes(m.cuisine) ? 0.15 : 0);
      return { item, score };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, 5);
  return top.length ? top[Math.floor(rng() * top.length)].item : null;
}

const sum = (items: PlanItem[], k: 'kcal' | 'proteinG') => items.reduce((n, i) => n + i[k], 0);

export function generateDay(
  pool: Meal[], prefs: PlanPrefs, targets: Targets, recentByDay: string[][], rng: () => number = Math.random,
): PlanItem[] {
  const recent = new Set(recentByDay.slice(-3).flat());
  let best: PlanItem[] = [];
  let bestErr = Infinity;
  for (let attempt = 0; attempt < 30; attempt++) {
    const items: PlanItem[] = [];
    for (const [slot, share] of SPLITS[prefs.mealsPerDay]) {
      const pick = pickForSlot(pool, slot, targets.calorieTarget * share, targets.proteinG * share, recent, prefs.cuisines, rng);
      if (pick) items.push(pick);
    }
    const kcalErr = Math.abs(sum(items, 'kcal') - targets.calorieTarget) / targets.calorieTarget;
    const proteinOk = sum(items, 'proteinG') >= targets.proteinG * 0.9;
    if (kcalErr <= 0.05 && proteinOk) return items;
    const err = kcalErr + (proteinOk ? 0 : 1);
    if (err < bestErr) { best = items; bestErr = err; }
  }
  return best;
}

export function generateWeek(meals: Meal[], prefs: PlanPrefs, targets: Targets, rng: () => number = Math.random): PlanItem[][] {
  const pool = eligibleMeals(meals, prefs);
  const days: PlanItem[][] = [];
  for (let d = 0; d < 7; d++) {
    days.push(generateDay(pool, prefs, targets, days.map((x) => x.map((i) => i.mealId)), rng));
  }
  return days;
}

/** Three alternatives in the same slot within +/-15% calories. */
export function swapOptions(pool: Meal[], current: PlanItem, rng: () => number = Math.random): Meal[] {
  return pool
    .filter((m) => m.slot === current.slot && m.id !== current.mealId)
    .filter((m) => Math.abs(scaled(m, snapServings(current.kcal / m.kcal)).kcal - current.kcal) / current.kcal <= 0.15)
    .sort(() => rng() - 0.5)
    .slice(0, 3);
}
