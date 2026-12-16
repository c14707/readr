-- ReadR database schema. Paste this whole file into Supabase > SQL Editor and click Run.

-- One row per user (created automatically when the admin adds a user)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text,
  is_admin boolean not null default false,
  start_level int not null default 1,          -- level the user says they start at (1..7, 7 = HSK 7-9)
  pinyin_mode text not null default 'graded',   -- all | graded | none
  created_at timestamptz not null default now()
);

-- Per-user word tracking
create table if not exists public.word_stats (
  user_id uuid not null references auth.users(id) on delete cascade,
  word text not null,
  level int not null default 0,       -- HSK level of the word (0 = not on HSK list)
  taps int not null default 0,        -- how many times the user tapped it (= didn't know it)
  seen int not null default 0,        -- how many times it appeared in a finished story
  seen_since_tap int not null default 0, -- exposures since last tap (used to decide it's learned)
  known boolean not null default false,
  first_tapped timestamptz,
  last_tapped timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, word)
);

-- Which stories each user has finished
create table if not exists public.reading_log (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id text not null,
  level int,
  taps int not null default 0,
  words int not null default 0,
  finished_at timestamptz not null default now()
);
create index if not exists reading_log_user on public.reading_log(user_id, finished_at desc);

-- Texts the admin pastes in (kept private, visible only to logged-in family users)
create table if not exists public.imported_stories (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  level int not null,
  body text not null,
  source text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Helper: is the current user an admin?
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

-- Atomic "user tapped a word" counter
create or replace function public.tap_word(p_word text, p_level int) returns void
language sql security definer set search_path = public as $$
  insert into public.word_stats (user_id, word, level, taps, first_tapped, last_tapped, seen_since_tap, known)
  values (auth.uid(), p_word, p_level, 1, now(), now(), 0, false)
  on conflict (user_id, word) do update
    set taps = word_stats.taps + 1, last_tapped = now(), seen_since_tap = 0,
        known = false, updated_at = now()
$$;

-- Record exposures for all words in a finished story (words: [{w:'你好', l:1}, ...] distinct)
create or replace function public.record_seen(p_words jsonb) returns void
language sql security definer set search_path = public as $$
  insert into public.word_stats (user_id, word, level, seen, seen_since_tap)
  select auth.uid(), x->>'w', coalesce((x->>'l')::int, 0), 1, 1
  from jsonb_array_elements(p_words) x
  on conflict (user_id, word) do update
    set seen = word_stats.seen + 1,
        seen_since_tap = word_stats.seen_since_tap + 1,
        updated_at = now()
$$;

alter table public.profiles enable row level security;
alter table public.word_stats enable row level security;
alter table public.reading_log enable row level security;
alter table public.imported_stories enable row level security;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select using (id = auth.uid() or public.is_admin());
-- Users may change only their own settings (never is_admin / username)
revoke update on public.profiles from authenticated, anon;
grant update (display_name, pinyin_mode, start_level) on public.profiles to authenticated;
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "own words" on public.word_stats;
create policy "own words" on public.word_stats for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "admin reads words" on public.word_stats;
create policy "admin reads words" on public.word_stats for select using (public.is_admin());

drop policy if exists "own log" on public.reading_log;
create policy "own log" on public.reading_log for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "admin reads log" on public.reading_log;
create policy "admin reads log" on public.reading_log for select using (public.is_admin());

drop policy if exists "read imports" on public.imported_stories;
create policy "read imports" on public.imported_stories for select using (auth.uid() is not null);
drop policy if exists "admin writes imports" on public.imported_stories;
create policy "admin writes imports" on public.imported_stories for all using (public.is_admin()) with check (public.is_admin());

grant execute on function public.tap_word(text, int) to authenticated;
grant execute on function public.record_seen(jsonb) to authenticated;
grant execute on function public.is_admin() to authenticated;

-- Create a profile automatically for every new login. The very first user becomes admin.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, display_name, is_admin, start_level)
  values (
    new.id,
    split_part(new.email, '@', 1),
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    not exists (select 1 from public.profiles),
    coalesce((new.raw_user_meta_data->>'start_level')::int, 1)
  )
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
