alter table profiles
  add column if not exists plan_choice text
    check (plan_choice in ('free', 'monthly', 'yearly'));

create table if not exists app_plan_snapshots (
  user_id uuid primary key references auth.users on delete cascade,
  week_start date not null,
  targets jsonb not null,
  plan jsonb not null,
  updated_at timestamptz not null default now()
);

alter table app_plan_snapshots enable row level security;
drop policy if exists "read own app plan" on app_plan_snapshots;
create policy "read own app plan" on app_plan_snapshots
  for select to authenticated using (user_id = auth.uid());
revoke all on app_plan_snapshots from anon, authenticated;
grant select on app_plan_snapshots to authenticated;

create or replace function save_app_plan_snapshot(
  p_week_start date,
  p_targets jsonb,
  p_plan jsonb
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  current_week date := date_trunc('week', timezone('UTC', now()))::date;
  has_premium boolean;
  has_current_plan boolean;
begin
  if uid is null then
    raise exception 'Sign in to save your meal plan.';
  end if;
  if p_week_start is distinct from current_week then
    raise exception 'Refresh the page to build a plan for the current week.';
  end if;
  if coalesce(jsonb_typeof(p_targets), '') <> 'object'
     or octet_length(p_targets::text) > 4096 then
    raise exception 'The meal plan targets are invalid.';
  end if;
  if coalesce(jsonb_typeof(p_plan), '') <> 'array' then
    raise exception 'The weekly meal plan is invalid.';
  end if;
  if jsonb_array_length(p_plan) <> 7
     or octet_length(p_plan::text) > 500000
     or exists (
       select 1
       from jsonb_array_elements(p_plan) as days(item)
       where case
         when jsonb_typeof(item) = 'array'
           then jsonb_array_length(item) not between 3 and 5
         else true
       end
     ) then
    raise exception 'The weekly meal plan is invalid.';
  end if;

  perform pg_advisory_xact_lock(hashtext(uid::text));
  select exists (
    select 1 from subscriptions
    where user_id = uid
      and status in ('active', 'trialing')
      and (current_period_end is null or current_period_end > now())
  ) into has_premium;
  select exists (
    select 1 from app_plan_snapshots
    where user_id = uid and week_start = current_week
  ) into has_current_plan;

  if has_current_plan and not has_premium then
    return false;
  end if;

  insert into app_plan_snapshots (user_id, week_start, targets, plan, updated_at)
  values (uid, current_week, p_targets, p_plan, now())
  on conflict (user_id) do update
    set week_start = excluded.week_start,
        targets = excluded.targets,
        plan = excluded.plan,
        updated_at = excluded.updated_at;
  return true;
end;
$$;

revoke all on function save_app_plan_snapshot(date, jsonb, jsonb) from public, anon;
grant execute on function save_app_plan_snapshot(date, jsonb, jsonb) to authenticated;
