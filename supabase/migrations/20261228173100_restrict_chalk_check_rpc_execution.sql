-- Public functions default to EXECUTE for PUBLIC; these SECURITY DEFINER RPCs
-- should only be callable by signed-in users after their in-function checks.
revoke execute on function public.record_chalk_check(uuid, uuid, smallint, smallint, smallint, text, text)
  from public, anon;
revoke execute on function public.start_verify_step(uuid, uuid, boolean)
  from public, anon;
revoke execute on function public.submit_verify_step(uuid, uuid, uuid)
  from public, anon;

grant execute on function public.record_chalk_check(uuid, uuid, smallint, smallint, smallint, text, text)
  to authenticated;
grant execute on function public.start_verify_step(uuid, uuid, boolean)
  to authenticated;
grant execute on function public.submit_verify_step(uuid, uuid, uuid)
  to authenticated;
