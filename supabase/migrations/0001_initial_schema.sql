-- Initial database schema and Row Level Security (RLS) policies
-- Run this in the Supabase Dashboard -> SQL Editor

create extension if not exists pgcrypto;

-- 1. Profiles
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  age integer not null default 25 check (age > 0 and age < 120),
  sex text not null default 'male' check (sex in ('male', 'female')),
  height_cm numeric(5,2) not null default 175 check (height_cm > 0),
  weight_kg numeric(5,2) not null default 75 check (weight_kg > 0),
  activity_level text not null default 'moderate' check (
    activity_level in ('sedentary', 'light', 'moderate', 'active', 'very_active')
  ),
  goal text not null default 'weight_loss' check (goal in ('weight_loss', 'maintenance')),
  calorie_deficit integer not null default 500 check (calorie_deficit >= 0),
  protein_target_g integer not null default 120 check (protein_target_g >= 0),
  notification_time text not null default '08:00',
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = user_id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = user_id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Plan Days
create table if not exists public.plan_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  day_of_week integer not null check (day_of_week >= 0 and day_of_week <= 6),
  workout_name text not null default '',
  is_rest_day boolean not null default false,
  unique (user_id, day_of_week)
);

alter table public.plan_days enable row level security;

create policy "Users can manage own plan days"
  on public.plan_days for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 3. Plan Exercises
create table if not exists public.plan_exercises (
  id uuid primary key default gen_random_uuid(),
  plan_day_id uuid not null references public.plan_days(id) on delete cascade,
  name text not null,
  target_sets integer not null default 3 check (target_sets > 0),
  target_reps integer not null default 10 check (target_reps > 0),
  sort_order integer not null default 0
);

alter table public.plan_exercises enable row level security;

create policy "Users can manage own plan exercises"
  on public.plan_exercises for all
  using (
    exists (
      select 1 from public.plan_days pd
      where pd.id = plan_exercises.plan_day_id
        and pd.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.plan_days pd
      where pd.id = plan_exercises.plan_day_id
        and pd.user_id = auth.uid()
    )
  );

-- 4. Workout Sessions
create table if not exists public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_day_id uuid references public.plan_days(id) on delete set null,
  date date not null default current_date,
  started_at timestamptz not null,
  ended_at timestamptz,
  duration_seconds integer check (duration_seconds >= 0),
  met_value numeric(4,2) default 5.0,
  calories_burnt_est numeric(7,2)
);

alter table public.workout_sessions enable row level security;

create policy "Users can manage own workout sessions"
  on public.workout_sessions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. Session Sets
create table if not exists public.session_sets (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  exercise_name text not null,
  set_number integer not null check (set_number > 0),
  reps integer not null check (reps >= 0),
  weight_kg numeric(6,2) not null default 0 check (weight_kg >= 0)
);

alter table public.session_sets enable row level security;

create policy "Users can manage own session sets"
  on public.session_sets for all
  using (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = session_sets.session_id
        and ws.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.workout_sessions ws
      where ws.id = session_sets.session_id
        and ws.user_id = auth.uid()
    )
  );

-- 6. Foods (cached from USDA / Open Food Facts, or custom user foods)
create table if not exists public.foods (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('usda', 'openfoodfacts', 'custom')),
  source_id text,
  name text not null,
  calories_per_100g numeric(8,2),
  protein_per_100g numeric(8,2),
  carbs_per_100g numeric(8,2),
  fat_per_100g numeric(8,2),
  iron_mg_per_100g numeric(8,4),
  zinc_mg_per_100g numeric(8,4),
  vitamin_d_mcg_per_100g numeric(8,4),
  vitamin_b12_mcg_per_100g numeric(8,4),
  vitamin_c_mg_per_100g numeric(8,4),
  vitamin_a_mcg_per_100g numeric(8,4),
  folate_mcg_per_100g numeric(8,4),
  biotin_mcg_per_100g numeric(8,4),
  omega3_g_per_100g numeric(8,4),
  created_by uuid references auth.users(id) on delete set null,
  unique (source, source_id)
);

alter table public.foods enable row level security;

create policy "Authenticated users can read shared or own foods"
  on public.foods for select
  to authenticated
  using (created_by is null or created_by = auth.uid());

create policy "Authenticated users can insert foods"
  on public.foods for insert
  to authenticated
  with check (created_by is null or created_by = auth.uid());

create policy "Users can update own custom foods"
  on public.foods for update
  to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

-- 7. Food Logs
create table if not exists public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  food_id uuid not null references public.foods(id) on delete restrict,
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  grams numeric(7,2) not null check (grams > 0),
  logged_at timestamptz not null default now()
);

alter table public.food_logs enable row level security;

create policy "Users can manage own food logs"
  on public.food_logs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 8. Nutrient References
create table if not exists public.nutrient_references (
  nutrient text primary key,
  daily_value numeric(8,2) not null,
  unit text not null,
  source_note text not null
);

alter table public.nutrient_references enable row level security;

create policy "Authenticated users can read nutrient references"
  on public.nutrient_references for select
  to authenticated
  using (true);

insert into public.nutrient_references (nutrient, daily_value, unit, source_note)
values
  ('iron', 18, 'mg', 'FDA Daily Value (adults, 2000 kcal reference)'),
  ('zinc', 11, 'mg', 'FDA Daily Value (adults)'),
  ('vitamin_d', 20, 'mcg', 'FDA Daily Value (adults)'),
  ('vitamin_b12', 2.4, 'mcg', 'FDA Daily Value (adults)'),
  ('vitamin_c', 90, 'mg', 'FDA Daily Value (adults)'),
  ('vitamin_a', 900, 'mcg', 'FDA Daily Value (adults, RAE)'),
  ('folate', 400, 'mcg', 'FDA Daily Value (adults, DFE)'),
  ('biotin', 30, 'mcg', 'FDA Daily Value (adults)'),
  ('omega3', 1.6, 'g', 'NIH Adequate Intake (ALA, adult male reference)')
on conflict (nutrient) do nothing;

-- 9. Bodyweight Logs
create table if not exists public.bodyweight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  weight_kg numeric(5,2) not null check (weight_kg > 0),
  logged_at timestamptz not null default now()
);

alter table public.bodyweight_logs enable row level security;

create policy "Users can manage own bodyweight logs"
  on public.bodyweight_logs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
