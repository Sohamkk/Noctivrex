create extension if not exists pg_trgm;

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  sex text check (sex in ('male','female','other')),
  date_of_birth date,
  height_cm numeric, weight_kg numeric,
  goal text check (goal in ('lose','maintain','gain')),
  goal_weight_kg numeric, pace_kg_per_week numeric,
  activity_level text check (activity_level in ('sedentary','light','moderate','active','very_active')),
  diet_type text check (diet_type in ('vegan','vegetarian','eggetarian','pescatarian','non_veg')),
  allergies text[] default '{}', cuisine_prefs text[] default '{}',
  meals_per_day int check (meals_per_day in (3,4,5)),
  unit_system text default 'metric',
  eat_back_percent int default 50 check (eat_back_percent in (0,50,100)),
  daily_step_goal int default 8000 check (daily_step_goal between 2000 and 30000),
  timezone text, health_flag boolean default false,
  onboarding_completed boolean default false,
  created_at timestamptz default now()
);

create table targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  effective_from date not null, bmr int, tdee int, calorie_target int,
  protein_g int, carbs_g int, fat_g int, water_ml int,
  created_at timestamptz default now()
);

create table weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  logged_on date not null, weight_kg numeric not null,
  unique (user_id, logged_on)
);

create table foods_cache (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('usda','off')),
  external_id text not null, name text not null, brand text,
  kcal_100g numeric, protein_100g numeric, carbs_100g numeric, fat_100g numeric, fiber_100g numeric,
  serving_g numeric, serving_label text,
  unique (source, external_id)
);
create index foods_cache_name_trgm on foods_cache using gin (name gin_trgm_ops);

create table food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  logged_on date not null,
  meal_slot text not null check (meal_slot in ('breakfast','lunch','dinner','snack')),
  food_name text not null,
  source text check (source in ('usda','off','custom','plan')),
  external_id text, quantity_g numeric,
  kcal numeric, protein_g numeric, carbs_g numeric, fat_g numeric,
  created_at timestamptz default now()
);
create index food_logs_user_day on food_logs (user_id, logged_on);

create table meals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slot text not null check (slot in ('breakfast','lunch','dinner','snack')),
  diet_type text not null check (diet_type in ('vegan','vegetarian','eggetarian','pescatarian','non_veg')),
  allergens text[] default '{}', cuisine text,
  kcal int, protein_g numeric, carbs_g numeric, fat_g numeric, fiber_g numeric,
  serving_desc text, ingredients jsonb default '[]', prep_minutes int
);

create table meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  week_start date not null, target_snapshot jsonb,
  created_at timestamptz default now()
);

create table meal_plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references meal_plans on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  plan_date date not null, slot text not null,
  meal_id uuid references meals, servings numeric,
  kcal int, protein_g int, carbs_g int, fat_g int,
  eaten boolean default false, swapped_from uuid
);
create index meal_plan_items_user_date on meal_plan_items (user_id, plan_date);

create table activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  type text not null check (type in ('walk','run')),
  source text not null check (source in ('gps','strava')),
  started_at timestamptz not null, duration_s int, distance_m numeric,
  steps int, kcal numeric, route jsonb, external_id text,
  unique (source, external_id)
);
create index activities_user_started on activities (user_id, started_at);

create table step_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  logged_on date not null, manual_steps int not null default 0,
  unique (user_id, logged_on)
);

create table water_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  logged_on date not null, ml int not null
);
create index weight_logs_user_day on weight_logs (user_id, logged_on);

create table integrations (
  user_id uuid not null references auth.users on delete cascade,
  provider text not null, access_token text, refresh_token text,
  expires_at timestamptz, athlete_id text, last_synced_at timestamptz,
  primary key (user_id, provider)
);

create table subscriptions (
  user_id uuid primary key references auth.users on delete cascade,
  stripe_customer_id text, stripe_subscription_id text,
  status text, plan text check (plan in ('monthly','yearly')),
  current_period_end timestamptz
);

create table usage_counters (
  user_id uuid not null references auth.users on delete cascade,
  week_start date not null,
  plan_generations int not null default 0, swaps int not null default 0,
  primary key (user_id, week_start)
);

create table api_rate_limits (
  user_id uuid not null references auth.users on delete cascade,
  fn text not null, window_start timestamptz not null, count int not null default 0,
  primary key (user_id, fn, window_start)
);

create table contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  email text not null check (char_length(email) between 3 and 200),
  message text not null check (char_length(message) between 1 and 5000),
  created_at timestamptz default now()
);

-- Row Level Security
alter table profiles enable row level security;
create policy "own profile" on profiles for all using (id = auth.uid()) with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['targets','weight_logs','food_logs','meal_plans','meal_plan_items','activities','step_logs','water_logs','usage_counters']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "own rows" on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

alter table meals enable row level security;
create policy "read meals" on meals for select to authenticated using (true);
alter table foods_cache enable row level security;
create policy "read foods" on foods_cache for select to authenticated using (true);

-- No client policies: service role only
alter table integrations enable row level security;
alter table subscriptions enable row level security;
alter table api_rate_limits enable row level security;

alter table contact_messages enable row level security;
create policy "anon insert" on contact_messages for insert to anon, authenticated with check (true);

-- Quota RPC. Free: 1 plan generation and 3 swaps per week (Monday start).
create or replace function consume_quota(feature text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  wk date := date_trunc('week', now())::date;
  premium boolean;
  row_ usage_counters;
begin
  if uid is null then return false; end if;
  select exists (select 1 from subscriptions where user_id = uid and status in ('active','trialing')) into premium;
  if premium then return true; end if;
  insert into usage_counters (user_id, week_start) values (uid, wk) on conflict do nothing;
  select * into row_ from usage_counters where user_id = uid and week_start = wk for update;
  if feature = 'plan_generation' then
    if row_.plan_generations >= 1 then return false; end if;
    update usage_counters set plan_generations = plan_generations + 1 where user_id = uid and week_start = wk;
  elsif feature = 'swap' then
    if row_.swaps >= 3 then return false; end if;
    update usage_counters set swaps = swaps + 1 where user_id = uid and week_start = wk;
  else
    return false;
  end if;
  return true;
end $$;
revoke all on function consume_quota(text) from public;
grant execute on function consume_quota(text) to authenticated;
