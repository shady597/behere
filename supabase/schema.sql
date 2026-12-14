-- BeHere (behere) schema — run in Supabase SQL Editor, or via `supabase db push`
-- after placing under supabase/migrations/. Requires Supabase Auth email sign-in.
-- Row Level Security: every table is owner-only. The payments server uses the
-- service-role key (server-only secret) to activate Premium on M-Pesa callback.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  phone text,
  subscription_status text not null default 'free' check (subscription_status in ('free', 'active', 'expired', 'cancelled')),
  premium_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  mode text not null check (mode in ('focus', 'beast')),
  duration_minutes integer not null check (duration_minutes > 0),
  blocked_apps jsonb not null default '[]'::jsonb,
  started_at timestamptz not null,
  ends_at timestamptz not null,
  completed_at timestamptz,
  xp_earned integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.daily_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  app_id text not null,
  label text not null,
  minutes integer not null default 0,
  opens integer not null default 0,
  primary key (user_id, day, app_id)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  phone text not null,
  amount_kes integer not null,
  checkout_request_id text unique,
  merchant_request_id text,
  mpesa_receipt text,
  result_code text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.sessions enable row level security;
alter table public.daily_usage enable row level security;
alter table public.payments enable row level security;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.sessions to authenticated;
grant select, insert, update, delete on public.daily_usage to authenticated;
grant select on public.payments to authenticated;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles
  for all to authenticated using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "own sessions" on public.sessions;
create policy "own sessions" on public.sessions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own usage" on public.daily_usage;
create policy "own usage" on public.daily_usage
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own payments" on public.payments;
create policy "own payments" on public.payments
  for select to authenticated using (auth.uid() = user_id);

-- Create a profile row automatically when a new auth user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1), ''),
    new.raw_user_meta_data ->> 'phone'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
