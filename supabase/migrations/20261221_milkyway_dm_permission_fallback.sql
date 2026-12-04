begin;

create or replace function public.mw_dm_contact_allowed(sender uuid, receiver uuid)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  sender_profile jsonb;
  receiver_profile jsonb;
  receiver_metadata jsonb;
  allow_messages text;
  follows_receiver boolean := false;
begin
  if sender is null or receiver is null or sender <> auth.uid() or sender = receiver then
    return false;
  end if;

  begin
    select to_jsonb(profile) into sender_profile
    from public.mw_profiles profile where profile.id = sender;
  exception when undefined_table or undefined_column then
    sender_profile := null;
  end;
  begin
    select to_jsonb(profile) into receiver_profile
    from public.mw_profiles profile where profile.id = receiver;
  exception when undefined_table or undefined_column then
    receiver_profile := null;
  end;

  select account.raw_user_meta_data into receiver_metadata
  from auth.users account where account.id = receiver;

  if lower(coalesce(sender_profile ->> 'is_banned', 'false')) = 'true' then return false; end if;
  if nullif(sender_profile ->> 'suspended_until', '') is not null then
    begin
      if (sender_profile ->> 'suspended_until')::timestamptz > now() then return false; end if;
    exception when invalid_datetime_format or datetime_field_overflow then
      return false;
    end;
  end if;

  allow_messages := coalesce(
    case when receiver_metadata #>> '{mw_preferences,allowMessages}' in ('everyone', 'followers', 'nobody')
      then receiver_metadata #>> '{mw_preferences,allowMessages}' end,
    receiver_profile ->> 'allow_messages',
    'everyone'
  );
  if allow_messages not in ('everyone', 'followers', 'nobody') then allow_messages := 'everyone'; end if;
  if allow_messages = 'nobody' then return false; end if;

  if allow_messages = 'followers' then
    begin
      select exists (
        select 1 from public.mw_follows follow
        where follow.follower_id = sender and follow.following_id = receiver
      ) into follows_receiver;
    exception when undefined_table or undefined_column then
      return false;
    end;
    if not follows_receiver then return false; end if;
  end if;

  begin
    if exists (
      select 1 from public.mw_blocks block
      where (block.blocker_id = sender and block.blocked_id = receiver)
        or (block.blocker_id = receiver and block.blocked_id = sender)
    ) then return false; end if;
  exception when undefined_table or undefined_column then
    null;
  end;

  return true;
end;
$$;

revoke all on function public.mw_dm_contact_allowed(uuid, uuid) from public, anon;
grant execute on function public.mw_dm_contact_allowed(uuid, uuid) to authenticated;

drop policy if exists mw_messages_send on public.mw_messages;
create policy mw_messages_send on public.mw_messages for insert to authenticated
  with check (sender_id = auth.uid() and public.mw_dm_contact_allowed(sender_id, receiver_id));

commit;
notify pgrst, 'reload schema';
