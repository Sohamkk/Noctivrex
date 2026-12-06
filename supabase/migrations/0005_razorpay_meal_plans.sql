alter table subscriptions
  drop column if exists stripe_customer_id,
  drop column if exists stripe_subscription_id,
  add column if not exists razorpay_customer_id text,
  add column if not exists razorpay_subscription_id text,
  add column if not exists cancel_at_cycle_end boolean not null default false,
  add column if not exists razorpay_event_created_at bigint not null default 0;

update subscriptions
set status = 'cancelled',
    plan = null,
    current_period_end = null,
    cancel_at_cycle_end = false
where razorpay_subscription_id is null;

create unique index if not exists subscriptions_razorpay_subscription_id
  on subscriptions (razorpay_subscription_id)
  where razorpay_subscription_id is not null;

create unique index if not exists meal_plans_user_week
  on meal_plans (user_id, week_start);

create or replace function reserve_razorpay_subscription(p_user_id uuid, p_plan text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  row_ subscriptions;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the billing service may reserve subscriptions.';
  end if;
  if p_user_id is null or p_plan is null or p_plan not in ('monthly', 'yearly') then
    raise exception 'A valid user and subscription plan are required.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_user_id::text));
  select * into row_ from subscriptions where user_id = p_user_id for update;

  if not found then
    insert into subscriptions (user_id, status, plan)
    values (p_user_id, 'creating', p_plan);
    return true;
  end if;

  if row_.status in ('active', 'trialing')
     and (row_.current_period_end is null or row_.current_period_end > now()) then
    raise exception 'Your subscription is already active.';
  end if;

  if row_.razorpay_subscription_id is not null
     and row_.status in ('created', 'authenticated', 'pending') then
    if row_.plan <> p_plan then
      raise exception 'Finish or cancel your pending subscription before choosing a different plan.';
    end if;
    return false;
  end if;

  if row_.status = 'creating' then
    raise exception 'Subscription setup is already in progress. Please retry shortly.';
  end if;

  update subscriptions
  set razorpay_subscription_id = null,
      razorpay_customer_id = null,
      status = 'creating',
      plan = p_plan,
      current_period_end = null,
      cancel_at_cycle_end = false,
      razorpay_event_created_at = 0
  where user_id = p_user_id;
  return true;
end;
$$;

revoke all on function reserve_razorpay_subscription(uuid, text) from public, anon, authenticated;
grant execute on function reserve_razorpay_subscription(uuid, text) to service_role;

create or replace function consume_quota(feature text) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  wk date := date_trunc('week', now())::date;
  premium boolean;
  row_ usage_counters;
begin
  if uid is null then return false; end if;
  select exists (
    select 1
    from subscriptions
    where user_id = uid
      and status in ('active', 'trialing')
      and (current_period_end is null or current_period_end > now())
  ) into premium;
  if premium then return true; end if;

  insert into usage_counters (user_id, week_start) values (uid, wk) on conflict do nothing;
  select * into row_ from usage_counters where user_id = uid and week_start = wk for update;
  if feature = 'plan_generation' then
    if row_.plan_generations >= 1 then return false; end if;
    update usage_counters set plan_generations = plan_generations + 1
      where user_id = uid and week_start = wk;
  elsif feature = 'swap' then
    if row_.swaps >= 3 then return false; end if;
    update usage_counters set swaps = swaps + 1
      where user_id = uid and week_start = wk;
  else
    return false;
  end if;
  return true;
end;
$$;

insert into meals (
  name, slot, diet_type, allergens, cuisine, kcal, protein_g, carbs_g, fat_g,
  fiber_g, serving_desc, ingredients, prep_minutes
)
select seed.name, seed.slot, 'vegan', seed.allergens, seed.cuisine, seed.kcal,
       seed.protein_g, seed.carbs_g, seed.fat_g, seed.fiber_g, seed.serving_desc,
       seed.ingredients, seed.prep_minutes
from (values
  ('Peanut butter banana oats', 'breakfast', array['peanuts','soy']::text[], 'Global', 420, 18, 61, 13, 10, '1 bowl', '["rolled oats","banana","peanut butter","soy milk"]'::jsonb, 10),
  ('Tofu scramble and toast', 'breakfast', array['soy','gluten']::text[], 'Global', 390, 25, 42, 12, 8, '1 plate', '["tofu","spinach","tomato","whole-grain toast"]'::jsonb, 15),
  ('Chickpea flour vegetable pancakes', 'breakfast', array[]::text[], 'Indian', 360, 19, 52, 8, 11, '2 pancakes', '["chickpea flour","onion","tomato","spinach"]'::jsonb, 20),
  ('Lentil quinoa lunch bowl', 'lunch', array[]::text[], 'Global', 560, 27, 86, 11, 18, '1 bowl', '["lentils","quinoa","cucumber","tomato","lemon"]'::jsonb, 30),
  ('Tofu brown rice bowl', 'lunch', array['soy','sesame']::text[], 'Asian', 590, 30, 78, 16, 10, '1 bowl', '["tofu","brown rice","broccoli","carrot","sesame"]'::jsonb, 25),
  ('Chickpea and avocado salad', 'lunch', array[]::text[], 'Mediterranean', 520, 20, 66, 20, 17, '1 large salad', '["chickpeas","avocado","mixed greens","cucumber","lemon"]'::jsonb, 15),
  ('Red lentil curry with brown rice', 'dinner', array[]::text[], 'Indian', 610, 28, 94, 12, 19, '1 plate', '["red lentils","brown rice","tomato","coconut milk","spinach"]'::jsonb, 35),
  ('Ginger tofu vegetable stir-fry', 'dinner', array['soy','sesame']::text[], 'Asian', 570, 32, 70, 16, 12, '1 plate', '["tofu","mixed vegetables","brown rice","ginger","sesame"]'::jsonb, 25),
  ('Black bean quinoa chilli', 'dinner', array[]::text[], 'Mexican', 600, 27, 91, 13, 20, '1 bowl', '["black beans","quinoa","tomato","bell pepper","corn"]'::jsonb, 30),
  ('Roasted chickpea snack cup', 'snack', array[]::text[], 'Global', 210, 11, 32, 5, 8, '1 cup', '["chickpeas","paprika","olive oil"]'::jsonb, 25),
  ('Soy yogurt with berries and seeds', 'snack', array['soy']::text[], 'Global', 230, 15, 27, 8, 6, '1 bowl', '["soy yogurt","berries","pumpkin seeds","chia seeds"]'::jsonb, 5),
  ('Hummus and whole-wheat pita', 'snack', array['sesame','gluten']::text[], 'Mediterranean', 260, 10, 39, 8, 8, '1 serving', '["hummus","whole-wheat pita","cucumber"]'::jsonb, 5)
) as seed(
  name, slot, allergens, cuisine, kcal, protein_g, carbs_g, fat_g, fiber_g,
  serving_desc, ingredients, prep_minutes
)
where not exists (select 1 from meals where meals.name = seed.name and meals.slot = seed.slot);

create or replace function save_meal_plan(
  p_week_start date,
  p_target_snapshot jsonb,
  p_items jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  saved_plan_id uuid;
  saved_item_count int;
begin
  if uid is null then
    raise exception 'Sign in to save a meal plan.';
  end if;
  if p_week_start is null or extract(isodow from p_week_start) <> 1 then
    raise exception 'Meal plan week must start on Monday.';
  end if;
  if coalesce(jsonb_typeof(p_items), '') <> 'array'
     or jsonb_array_length(p_items) < 21
     or jsonb_array_length(p_items) > 35 then
    raise exception 'A weekly plan must contain 21 to 35 meal items.';
  end if;
  if not consume_quota('plan_generation') then
    raise exception 'PLAN_GENERATION_LIMIT';
  end if;

  insert into meal_plans (user_id, week_start, target_snapshot)
  values (uid, p_week_start, p_target_snapshot)
  on conflict (user_id, week_start)
  do update set target_snapshot = excluded.target_snapshot
  returning id into saved_plan_id;

  delete from meal_plan_items where plan_id = saved_plan_id;

  insert into meal_plan_items (
    plan_id, user_id, plan_date, slot, meal_id, servings,
    kcal, protein_g, carbs_g, fat_g
  )
  select
    saved_plan_id,
    uid,
    item.plan_date,
    item.slot,
    item.meal_id,
    item.servings,
    item.kcal,
    item.protein_g,
    item.carbs_g,
    item.fat_g
  from jsonb_to_recordset(p_items) as item(
    plan_date date,
    slot text,
    meal_id uuid,
    servings numeric,
    kcal int,
    protein_g int,
    carbs_g int,
    fat_g int
  )
  where item.plan_date >= p_week_start
    and item.plan_date < p_week_start + 7
    and item.slot in ('breakfast', 'lunch', 'dinner', 'snack')
    and item.servings between 0.5 and 2
    and item.kcal >= 0
    and item.protein_g >= 0
    and item.carbs_g >= 0
    and item.fat_g >= 0;

  get diagnostics saved_item_count = row_count;
  if saved_item_count <> jsonb_array_length(p_items) then
    raise exception 'One or more meal plan items are invalid.';
  end if;

  return saved_plan_id;
end;
$$;

revoke all on function save_meal_plan(date, jsonb, jsonb) from public;
grant execute on function save_meal_plan(date, jsonb, jsonb) to authenticated;
