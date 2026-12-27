-- Hourly caps on AI calls: per user, and across all users (anonymous accounts are cheap to create).
create table public.ai_usage (
  user_id uuid not null,
  used_at timestamptz not null default now()
);
create index ai_usage_used_at_idx on public.ai_usage (used_at);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.consume_ai_quota()
returns boolean language plpgsql security definer set search_path = public as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then return false; end if;
  perform pg_advisory_xact_lock(hashtext('ai_quota'));
  delete from ai_usage where used_at < now() - interval '1 hour';
  if (select count(*) from ai_usage where user_id = v_user) >= 40
     or (select count(*) from ai_usage) >= 600 then
    return false;
  end if;
  insert into ai_usage (user_id) values (v_user);
  return true;
end;
$$;
revoke all on function public.consume_ai_quota() from public, anon;
grant execute on function public.consume_ai_quota() to authenticated;

-- Block app users from changing is_admin; the SQL editor and service role still can.
create or replace function public.protect_profile_admin_flag()
returns trigger language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') and new.is_admin is distinct from old.is_admin then
    raise exception 'cannot_modify_admin_flag';
  end if;
  return new;
end;
$$;
