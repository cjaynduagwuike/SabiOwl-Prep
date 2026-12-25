create table public.student_peer_study_queue (
  user_id uuid not null references public.profiles(id) on delete cascade,
  term_id uuid not null,
  course_id uuid not null,
  bounty_id uuid not null references public.stumble_bounties(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, term_id, bounty_id),
  foreign key (user_id, term_id, course_id)
    references public.student_course_terms(user_id, term_id, course_id) on delete cascade
);

create index student_peer_study_queue_recent_idx
  on public.student_peer_study_queue (user_id, term_id, created_at desc);

alter table public.student_peer_study_queue enable row level security;
revoke all on public.student_peer_study_queue from anon, authenticated;
grant select, insert, delete on public.student_peer_study_queue to authenticated;

create policy "Read own peer study queue" on public.student_peer_study_queue
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Save own reported peer step" on public.student_peer_study_queue
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.student_course_terms s
      where s.user_id = student_peer_study_queue.user_id
        and s.term_id = student_peer_study_queue.term_id
        and s.course_id = student_peer_study_queue.course_id
        and s.is_selected
    )
    and exists (
      select 1 from public.stumble_bounties b
      where b.id = student_peer_study_queue.bounty_id
        and b.course_id = student_peer_study_queue.course_id
    )
  );
create policy "Remove own peer study queue item" on public.student_peer_study_queue
  for delete to authenticated using (user_id = (select auth.uid()));
