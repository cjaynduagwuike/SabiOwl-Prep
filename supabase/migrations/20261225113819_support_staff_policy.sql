create policy "Staff read support requests" on public.support_requests for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin));
create policy "Staff reply to support requests" on public.support_requests for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin));
grant update (status, staff_reply, updated_at) on public.support_requests to authenticated;
