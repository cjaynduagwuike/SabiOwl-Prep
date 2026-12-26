create or replace function public.resolve_stumble_bounty(p_bounty_id uuid, p_aha_translation_md text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean text := trim(coalesce(p_aha_translation_md, ''));
  v_bounty stumble_bounties%rowtype;
begin
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'demo_cannot_publish_peer_notes';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.is_admin
  ) and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('admin', 'creator') then
    raise exception 'creator_access_required';
  end if;

  if v_clean = '' then
    raise exception 'empty_translation';
  end if;

  if char_length(v_clean) > 800 then
    raise exception 'translation_too_long';
  end if;

  select * into v_bounty
  from public.stumble_bounties
  where id = p_bounty_id
  for update;

  if not found then
    raise exception 'bounty_not_found';
  end if;

  if v_bounty.moderation_status = 'approved' then
    raise exception 'bounty_already_approved';
  end if;

  if v_bounty.status = 'resolved'
     and v_bounty.moderation_status = 'pending'
     and v_bounty.resolved_by is distinct from v_user_id then
    raise exception 'bounty_pending_review';
  end if;

  update public.stumble_bounties
  set status = 'resolved',
      moderation_status = 'pending',
      aha_translation_md = v_clean,
      resolved_by = v_user_id,
      resolved_at = now(),
      reviewed_by = null,
      reviewed_at = null
  where id = p_bounty_id
  returning * into v_bounty;

  return jsonb_build_object(
    'bounty_id', v_bounty.id,
    'status', v_bounty.status,
    'moderation_status', v_bounty.moderation_status,
    'aha_translation_md', v_bounty.aha_translation_md
  );
end;
$$;

revoke execute on function public.resolve_stumble_bounty(uuid, text) from public, anon;
grant execute on function public.resolve_stumble_bounty(uuid, text) to authenticated;
