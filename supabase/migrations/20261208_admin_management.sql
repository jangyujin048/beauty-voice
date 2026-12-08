-- Apply after 15_bc_lounge_store_leaders.sql, before deploying the frontend.
begin;
do $$ begin
 if not exists(select 1 from public.beauty_voice_members where email='wkddbwls000408@gmail.com' and is_active) then
  raise exception '총괄 관리자 이메일을 먼저 활성 구성원으로 등록해주세요: wkddbwls000408@gmail.com';
 end if;
end $$;
create table if not exists public.bv_access_owner(email text primary key);
revoke all on public.bv_access_owner from public,anon,authenticated;
alter table public.bv_access_owner enable row level security;
insert into public.bv_access_owner values ('wkddbwls000408@gmail.com') on conflict do nothing;
insert into public.admin_users(email) select email from public.bv_access_owner o where not exists(select 1 from public.admin_users a where lower(btrim(a.email))=o.email);
create table if not exists public.bv_admin_audit(id bigint generated always as identity primary key,actor_id uuid,member_email text,action text,created_at timestamptz not null default now());
alter table public.bv_admin_audit enable row level security;
revoke all on public.bv_admin_audit from public,anon,authenticated;
create or replace function public.bv_is_access_owner() returns boolean language sql stable security definer set search_path='' as $$
 select public.beauty_voice_can_reply_official() and exists(select 1 from auth.users u join public.bv_access_owner o on o.email=lower(btrim(u.email)) where u.id=auth.uid() and u.email_confirmed_at is not null);
$$;
revoke all on function public.bv_is_access_owner() from public,anon;
grant execute on function public.bv_is_access_owner() to authenticated;
-- No browser role may change the administrator table directly, including legacy policies.
revoke insert,update,delete,truncate on public.admin_users from public,anon,authenticated;
create or replace function public.bv_admin_directory() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.beauty_voice_can_reply_official() then raise exception '운영진만 조회할 수 있습니다.' using errcode='42501'; end if;
 return jsonb_build_object('can_manage',public.bv_is_access_owner(),'roles',coalesce((select jsonb_agg(jsonb_build_object('email',m.email,'role',case when exists(select 1 from public.bv_access_owner o where o.email=m.email) then 'owner' when exists(select 1 from public.admin_users a where lower(btrim(a.email))=m.email) then 'admin' else 'member' end)) from public.beauty_voice_members m),'[]'::jsonb));
end; $$;
create or replace function public.bv_set_admin(p_member_id uuid,p_enabled boolean) returns void language plpgsql security definer set search_path='' as $$
declare m public.beauty_voice_members; was_admin boolean;
begin
 -- Serialize all permission changes; recheck authorization after acquiring the lock.
 perform pg_advisory_xact_lock(741208);
 if not public.bv_is_access_owner() then raise exception '총괄 관리자만 운영진 권한을 변경할 수 있습니다.' using errcode='42501'; end if;
 if p_enabled is null then raise exception '권한 설정을 확인해주세요.'; end if;
 select * into m from public.beauty_voice_members where id=p_member_id for update;
 if not found then raise exception '구성원을 찾을 수 없습니다.'; end if;
 if exists(select 1 from public.bv_access_owner o where o.email=m.email) then raise exception '총괄 관리자 권한은 이 화면에서 변경할 수 없습니다.'; end if;
 if p_enabled and not m.is_active then raise exception '이용 중인 구성원에게만 운영진 권한을 부여할 수 있습니다.'; end if;
 if not p_enabled and m.store_id='operations' then raise exception '먼저 소속을 실제 매장으로 변경한 후 권한을 회수해주세요.'; end if;
 select exists(select 1 from public.admin_users a where lower(btrim(a.email))=m.email) into was_admin;
 if was_admin=p_enabled then return; end if;
 if p_enabled then insert into public.admin_users(email) values(m.email);
 else delete from public.admin_users a where lower(btrim(a.email))=m.email; end if;
 insert into public.bv_admin_audit(actor_id,member_email,action) values(auth.uid(),m.email,case when p_enabled then 'grant' else 'revoke' end);
end; $$;
create or replace function public.bv_protect_access_members() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.bv_access_owner o where o.email=old.email) then
  if tg_op='DELETE' then raise exception '총괄 관리자는 삭제할 수 없습니다.'; end if;
  if not new.is_active or new.email is distinct from old.email then raise exception '총괄 관리자는 이용 중지하거나 계정을 변경할 수 없습니다.'; end if;
 end if;
 if tg_op='DELETE' then
  if exists(select 1 from public.admin_users a where lower(btrim(a.email))=old.email) then raise exception '운영진 권한을 먼저 회수한 후 삭제해주세요.'; end if;
  return old;
 end if;
 return new;
end; $$;
drop trigger if exists bv_protect_access_members on public.beauty_voice_members;
create trigger bv_protect_access_members before update or delete on public.beauty_voice_members for each row execute function public.bv_protect_access_members();
revoke all on function public.bv_admin_directory(),public.bv_set_admin(uuid,boolean),public.bv_protect_access_members() from public,anon;
grant execute on function public.bv_admin_directory(),public.bv_set_admin(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
