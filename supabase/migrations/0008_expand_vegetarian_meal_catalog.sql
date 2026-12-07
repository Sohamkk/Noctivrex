insert into meals (
  name, slot, diet_type, allergens, cuisine, kcal, protein_g, carbs_g, fat_g,
  fiber_g, serving_desc, ingredients, prep_minutes
)
select seed.name, seed.slot, 'vegetarian', seed.allergens, seed.cuisine, seed.kcal,
       seed.protein_g, seed.carbs_g, seed.fat_g, seed.fiber_g, seed.serving_desc,
       seed.ingredients, seed.prep_minutes
from (values
  ('Spinach ricotta breakfast toast', 'breakfast', array['dairy','gluten']::text[], 'Mediterranean', 430, 22, 50, 16, 7, '2 slices', '["whole-grain bread","ricotta","spinach","tomato"]'::jsonb, 15),
  ('Mushroom cheddar breakfast hash', 'breakfast', array['dairy']::text[], 'Global', 460, 24, 54, 17, 7, '1 bowl', '["potatoes","mushrooms","cheddar","spinach"]'::jsonb, 25),
  ('Cottage cheese avocado bagel', 'breakfast', array['dairy','gluten']::text[], 'Western', 480, 28, 58, 16, 8, '1 bagel', '["bagel","cottage cheese","avocado","tomato"]'::jsonb, 10),
  ('Vegetable pesto pasta', 'lunch', array['dairy','gluten','tree_nuts']::text[], 'Mediterranean', 610, 24, 82, 18, 9, '1 bowl', '["whole-wheat pasta","basil pesto","zucchini","bell pepper","parmesan"]'::jsonb, 25),
  ('Paneer tikka quinoa bowl', 'lunch', array['dairy']::text[], 'Indian', 620, 33, 70, 20, 11, '1 bowl', '["paneer","quinoa","cucumber","tomato","yogurt","spices"]'::jsonb, 30),
  ('Greek lentil feta salad', 'lunch', array['dairy']::text[], 'Mediterranean', 560, 26, 66, 19, 17, '1 large bowl', '["lentils","feta","cucumber","tomato","olives","lemon"]'::jsonb, 20),
  ('Chickpea paneer curry with rice', 'dinner', array['dairy']::text[], 'Indian', 630, 28, 86, 19, 13, '1 plate', '["chickpeas","paneer","tomato","brown rice","curry spices"]'::jsonb, 30),
  ('Spinach ricotta stuffed shells', 'dinner', array['dairy','gluten']::text[], 'Italian', 640, 31, 78, 22, 8, '1 plate', '["pasta shells","ricotta","spinach","tomato sauce"]'::jsonb, 40),
  ('Vegetable moussaka', 'dinner', array['dairy','gluten']::text[], 'Mediterranean', 620, 24, 76, 21, 14, '1 plate', '["eggplant","lentils","tomato","bechamel","potatoes"]'::jsonb, 45)
) as seed(
  name, slot, allergens, cuisine, kcal, protein_g, carbs_g, fat_g, fiber_g,
  serving_desc, ingredients, prep_minutes
)
where not exists (
  select 1
  from meals
  where meals.name = seed.name
    and meals.slot = seed.slot
    and meals.diet_type = 'vegetarian'
);
