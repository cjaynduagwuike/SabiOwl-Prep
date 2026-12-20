-- ============================================================
-- Add first_name and avatar_url to profiles
-- ============================================================

alter table public.profiles
  add column if not exists first_name text,
  add column if not exists avatar_url text;

-- Backfill first_name from existing display_name when available
update public.profiles
set first_name = split_part(trim(display_name), ' ', 1)
where first_name is null
  and display_name is not null
  and trim(display_name) <> '';

-- Keep handle_new_user() in sync so email signup and Google OAuth
-- automatically populate first_name and avatar_url when present.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
  v_first_name text;
  v_avatar_url text;
begin
  v_full_name := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name'
  );
  v_first_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'first_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'given_name'), ''),
    nullif(split_part(trim(coalesce(v_full_name, '')), ' ', 1), '')
  );
  v_avatar_url := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
  );

  insert into public.profiles (id, display_name, first_name, avatar_url)
  values (
    new.id,
    v_full_name,
    v_first_name,
    v_avatar_url
  )
  on conflict (id) do nothing;

  return new;
end;
$$;
