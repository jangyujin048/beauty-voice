-- Apply after 14_bc_lounge_admin_groups.sql. Leader is display metadata, never admin authority.
begin;
alter table public.beauty_voice_members add column if not exists is_store_leader boolean not null default false;
-- Keep existing admin-only membership write RLS and guard trigger unchanged.
create or replace function public.bv_lounge_organization()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.bv_lounge_member() is null then raise exception 'Active membership required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(item order by (id='operations'),sort_order,id) from (
  select s.id,s.sort_order,jsonb_build_object('id',s.id,'name',s.name,'members',coalesce((
   select jsonb_agg(jsonb_build_object('id',m.id,'name',m.full_name,'store_id',m.store_id,'store_name',actual_store.name,'cohort',m.cohort,'level',m.level,
   'is_store_leader',m.is_store_leader,'role_title',m.role_title,'responsibilities',m.responsibilities,
   'has_profile',public.bv_lounge_visible(m.id),
   'avatar_path',case when public.bv_lounge_visible(m.id) then p.avatar_path else null end)
   order by (s.id<>'operations' and m.is_store_leader) desc, nullif(m.level,0) desc nulls last, nullif(m.cohort,0) asc nulls last, lower(m.full_name) collate pg_catalog."C" asc nulls last, m.id)
   from public.beauty_voice_members m join public.beauty_voice_stores actual_store on actual_store.id=m.store_id left join public.bv_lounge_profiles p on p.member_id=m.id
   where m.is_active and (
     (s.id<>'operations' and m.store_id=s.id)
     or (s.id='operations' and exists(
       select 1 from public.admin_users a where lower(btrim(a.email))=m.email
     ))
   )
  ),'[]'::jsonb)) item
  from public.beauty_voice_stores s
 ) groups),'[]'::jsonb);
end $$;
revoke all on function public.bv_lounge_organization() from public,anon,authenticated;
grant execute on function public.bv_lounge_organization() to authenticated;
notify pgrst,'reload schema';
commit;
