-- Prerequisite: member_identity + bc_lounge. Active members appear automatically.
begin;
alter table public.beauty_voice_members add column if not exists role_title text;
alter table public.beauty_voice_members add column if not exists responsibilities text;
do $$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.beauty_voice_members'::regclass and conname='bv_member_role_title_check') then
 alter table public.beauty_voice_members add constraint bv_member_role_title_check check(role_title is null or (role_title=btrim(role_title) and length(role_title) between 1 and 80)); end if;
 if not exists(select 1 from pg_constraint where conrelid='public.beauty_voice_members'::regclass and conname='bv_member_responsibilities_check') then
 alter table public.beauty_voice_members add constraint bv_member_responsibilities_check check(responsibilities is null or (responsibilities=btrim(responsibilities) and length(responsibilities) between 1 and 500)); end if;
end $$;
-- Membership writes retain existing admin-only RLS. Never return email or auth user ID.
create or replace function public.bv_lounge_organization()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.bv_lounge_member() is null then raise exception 'Active membership required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(item order by (id='operations'),sort_order,id) from (
  select s.id,s.sort_order,jsonb_build_object('id',s.id,'name',s.name,'members',coalesce((
   select jsonb_agg(jsonb_build_object('id',m.id,'name',m.full_name,'store_id',m.store_id,'store_name',s.name,'cohort',m.cohort,'level',m.level,
   'role_title',m.role_title,'responsibilities',m.responsibilities,
   'has_profile',public.bv_lounge_visible(m.id),
   'avatar_path',case when public.bv_lounge_visible(m.id) then p.avatar_path else null end)
   order by m.full_name nulls last,m.id)
   from public.beauty_voice_members m left join public.bv_lounge_profiles p on p.member_id=m.id
   where m.store_id=s.id and m.is_active
  ),'[]'::jsonb)) item
  from public.beauty_voice_stores s
 ) groups),'[]'::jsonb);
end $$;
revoke all on function public.bv_lounge_organization() from public,anon,authenticated;
grant execute on function public.bv_lounge_organization() to authenticated;
notify pgrst,'reload schema';
commit;
