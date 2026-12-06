create table workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  workout_type text not null check (workout_type in ('bodyweight', 'gym')),
  workout_name text not null check (char_length(workout_name) between 1 and 120),
  duration_minutes int not null check (duration_minutes between 1 and 180),
  kcal_estimate int not null default 0 check (kcal_estimate >= 0),
  completed_at timestamptz not null default now()
);

create index workout_logs_user_completed on workout_logs (user_id, completed_at desc);
alter table workout_logs enable row level security;
create policy "own workout logs" on workout_logs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
