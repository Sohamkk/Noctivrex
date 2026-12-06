insert into meals (
  name, slot, diet_type, allergens, cuisine, kcal, protein_g, carbs_g, fat_g,
  fiber_g, serving_desc, ingredients, prep_minutes
)
select seed.name, seed.slot, 'vegan', seed.allergens, seed.cuisine, seed.kcal,
       seed.protein_g, seed.carbs_g, seed.fat_g, seed.fiber_g, seed.serving_desc,
       seed.ingredients, seed.prep_minutes
from (values
  ('Apple cinnamon quinoa porridge', 'breakfast', array[]::text[], 'Global', 405, 13, 75, 7, 11, '1 bowl', '["quinoa","apple","water","cinnamon","maple syrup","chia seeds"]'::jsonb, 20),
  ('Sweet potato chickpea breakfast hash', 'breakfast', array[]::text[], 'Global', 420, 18, 72, 7, 15, '1 bowl', '["sweet potato","chickpeas","spinach","onion","cumin"]'::jsonb, 25),
  ('Buckwheat berry breakfast bowl', 'breakfast', array[]::text[], 'Global', 390, 14, 68, 9, 12, '1 bowl', '["buckwheat groats","berries","banana","flaxseed","water"]'::jsonb, 20),
  ('White bean quinoa herb bowl', 'lunch', array[]::text[], 'Mediterranean', 540, 25, 86, 12, 16, '1 bowl', '["white beans","quinoa","cucumber","tomato","parsley","lemon"]'::jsonb, 25),
  ('Lentil stuffed sweet potato bowl', 'lunch', array[]::text[], 'Global', 560, 26, 96, 8, 22, '1 bowl', '["brown lentils","sweet potato","spinach","tomato"]'::jsonb, 35),
  ('Black bean corn avocado salad', 'lunch', array[]::text[], 'Mexican', 530, 22, 76, 17, 20, '1 large salad', '["black beans","corn","avocado","lettuce","tomato","lime"]'::jsonb, 20),
  ('Lentil and brown rice stuffed peppers', 'dinner', array[]::text[], 'Mediterranean', 610, 28, 103, 9, 18, '2 pepper halves', '["bell peppers","lentils","brown rice","tomato","onion"]'::jsonb, 45),
  ('Chickpea cauliflower tomato curry', 'dinner', array[]::text[], 'Indian', 630, 21, 104, 14, 18, '1 plate', '["chickpeas","cauliflower","tomato","brown rice","curry spices"]'::jsonb, 35),
  ('White bean spinach stew with polenta', 'dinner', array[]::text[], 'Global', 590, 24, 93, 12, 18, '1 bowl', '["white beans","spinach","tomato","polenta","garlic"]'::jsonb, 35)
) as seed(
  name, slot, allergens, cuisine, kcal, protein_g, carbs_g, fat_g, fiber_g,
  serving_desc, ingredients, prep_minutes
)
where not exists (
  select 1
  from meals
  where meals.name = seed.name
    and meals.slot = seed.slot
);
