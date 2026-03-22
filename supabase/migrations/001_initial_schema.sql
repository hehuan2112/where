-- ============================================================
-- WHERE — Daily Location Challenge: Initial Schema
-- ============================================================

-- ── Extensions ───────────────────────────────────────────────
create extension if not exists "uuid-ossp";

-- ── profiles ─────────────────────────────────────────────────
-- One row per authenticated user, created automatically on sign-up.
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text unique,
  created_at  timestamptz not null default now()
);

-- Auto-create a profile row when a new auth user is created.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ── challenges ────────────────────────────────────────────────
-- target_lat / target_lng are stored here but NEVER exposed
-- to the frontend via the public_challenges view (see below).
create table if not exists public.challenges (
  id            uuid primary key default uuid_generate_v4(),
  title         text not null,
  image_url     text not null,
  release_date  date not null,
  status        text not null default 'scheduled'
                  check (status in ('scheduled', 'active', 'archived')),
  difficulty    text check (difficulty in ('easy', 'medium', 'hard')),
  hint          text,
  target_lat    double precision not null,
  target_lng    double precision not null,
  created_at    timestamptz not null default now()
);

create index if not exists challenges_release_date_idx on public.challenges(release_date);
create index if not exists challenges_status_idx on public.challenges(status);

-- Public-safe view: strips the secret coordinates.
-- The frontend reads from this view, never from the base table.
create or replace view public.public_challenges as
  select
    id,
    title,
    image_url,
    release_date,
    status,
    difficulty,
    hint,
    created_at
  from public.challenges;

-- ── guesses ───────────────────────────────────────────────────
create table if not exists public.guesses (
  id                   uuid primary key default uuid_generate_v4(),
  challenge_id         uuid not null references public.challenges(id) on delete cascade,
  user_id              uuid references auth.users(id) on delete set null,
  anonymous_session_id text,
  guessed_lat          double precision not null,
  guessed_lng          double precision not null,
  distance_km          double precision not null,
  score                integer not null default 0,
  feedback             text not null,
  target_lat           double precision not null, -- stored for post-reveal; not surfaced pre-submission
  target_lng           double precision not null,
  created_at           timestamptz not null default now(),
  -- At least one identity must be set
  constraint must_have_identity check (
    user_id is not null or anonymous_session_id is not null
  )
);

-- Unique submission enforcement via partial indexes (NULLS are ignored by UNIQUE constraints).
create unique index if not exists guesses_unique_user
  on public.guesses(challenge_id, user_id)
  where user_id is not null;

create unique index if not exists guesses_unique_anon
  on public.guesses(challenge_id, anonymous_session_id)
  where anonymous_session_id is not null;

-- Leaderboard query performance
create index if not exists guesses_challenge_score_idx
  on public.guesses(challenge_id, score desc);

create index if not exists guesses_user_idx
  on public.guesses(user_id);

-- ── leaderboard view ─────────────────────────────────────────
create or replace view public.leaderboard as
  select
    g.id,
    g.challenge_id,
    coalesce(p.username, 'Anonymous') as display_name,
    (g.user_id is null)               as is_anonymous,
    g.distance_km,
    g.score,
    g.created_at                      as guessed_at,
    rank() over (
      partition by g.challenge_id
      order by g.distance_km asc
    )::int                            as rank
  from public.guesses g
  left join public.profiles p on p.id = g.user_id;

-- ── Row-Level Security ────────────────────────────────────────

-- profiles: users can read all profiles (for leaderboard names),
--           but only update/delete their own.
alter table public.profiles enable row level security;

create policy "profiles: public read"
  on public.profiles for select using (true);

create policy "profiles: own update"
  on public.profiles for update using (auth.uid() = id);

-- challenges: the base table with coordinates is only accessible by
--             service-role (Edge Functions). Anon/authenticated users
--             must go through the public_challenges view.
alter table public.challenges enable row level security;

create policy "challenges: no direct client access"
  on public.challenges for select using (false);

-- guesses: users can read all guesses (for leaderboard),
--          but can only insert their own (enforced in Edge Function too).
alter table public.guesses enable row level security;

create policy "guesses: public read"
  on public.guesses for select using (true);

-- Inserts are only allowed via the Edge Function (service-role key), so
-- we intentionally omit an insert policy for authenticated/anon roles here.
-- If you want to allow direct inserts (not recommended), add one.

-- ── Grant view access ─────────────────────────────────────────
grant select on public.public_challenges to anon, authenticated;
grant select on public.leaderboard to anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (username) on public.profiles to authenticated;
grant select on public.guesses to anon, authenticated;
