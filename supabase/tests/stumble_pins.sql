-- Run against a migrated local database with one published blueprint week and
-- two non-anonymous auth users. Entire fixture rolls back.
begin;
do $$
declare
  course uuid;
  week smallint;
  first_user uuid;
  second_user uuid;
  result jsonb;
  pin_count integer;
  bounty_count integer;
begin
  select bw.course_id, bw.week_number into course, week
  from public.blueprint_weeks bw limit 1;
  select id into first_user from auth.users where coalesce(is_anonymous, false) = false order by id limit 1;
  select id into second_user from auth.users where coalesce(is_anonymous, false) = false and id <> first_user order by id limit 1;
  if course is null or first_user is null or second_user is null then
    raise exception 'test requires a blueprint week and two real users';
  end if;

  insert into public.stumble_bounties (course_id, week_number, example_index, step_index, stumble_count)
  values (course, week, 99, 99, 24)
  on conflict (course_id, week_number, example_index, step_index)
  do update set stumble_count = 24;

  perform set_config('request.jwt.claim.sub', first_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', first_user, 'is_anonymous', false)::text, true);
  result := public.log_stumble_pin(course, week, 99, 99, 'first');
  if (result ->> 'already_pinned')::boolean then raise exception 'first pin incorrectly marked duplicate'; end if;
  if (result ->> 'stumble_count')::integer <> 1 then raise exception 'first real pin must replace illustrative count'; end if;
  result := public.log_stumble_pin(course, week, 99, 99, 'repeat');
  if not (result ->> 'already_pinned')::boolean then raise exception 'repeat pin should be idempotent'; end if;

  perform set_config('request.jwt.claim.sub', second_user::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', second_user, 'is_anonymous', false)::text, true);
  result := public.log_stumble_pin(course, week, 99, 99, 'second student');
  select count(*) into pin_count from public.stumble_pins
    where course_id = course and week_number = week and example_index = 99 and step_index = 99;
  select stumble_count into bounty_count from public.stumble_bounties
    where course_id = course and week_number = week and example_index = 99 and step_index = 99;
  if pin_count <> 2 or bounty_count <> 2 or (result ->> 'stumble_count')::integer <> 2 then
    raise exception 'expected two unique pins and cohort count of two, got %, %', pin_count, bounty_count;
  end if;
end $$;
rollback;
