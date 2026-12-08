-- Apply after 16_admin_management.sql. Existing R&R and admin-only table RLS are preserved.
begin;
CREATE OR REPLACE FUNCTION public.beauty_voice_guard_member()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.beauty_voice_can_reply_official() then
    if tg_op <> 'UPDATE' then raise exception '본인 담당 업무만 수정할 수 있습니다.' using errcode='42501'; end if;
    if not exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and lower(btrim(u.email))=old.email) or not old.is_active
      or (to_jsonb(new)-array['role_title','responsibilities']) is distinct from (to_jsonb(old)-array['role_title','responsibilities']) then
      raise exception '본인 담당 역할과 업무만 수정할 수 있습니다.' using errcode='42501';
    end if;
    new.updated_by := auth.uid(); new.updated_at := clock_timestamp();
    return new;
  end if;
  new.email := lower(btrim(new.email));
  if new.store_id='operations' and not exists(select 1 from public.admin_users a where lower(btrim(a.email))=new.email) then
    raise exception '운영진 소속은 기존 운영진 계정에만 지정할 수 있습니다.' using errcode='23514';
  end if;
  if tg_op='UPDATE' and not new.is_active and exists(select 1 from auth.users u where u.id=auth.uid() and lower(btrim(u.email))=old.email) then
    raise exception '본인 계정은 이용 중지할 수 없습니다. 다른 운영진에게 요청해주세요.' using errcode='23514';
  end if;
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.email is distinct from old.email then
      raise exception 'Member identity cannot be changed; pause the old membership and register the new email' using errcode='42501';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  else
    new.created_by := auth.uid();
    new.created_at := clock_timestamp();
  end if;
  new.updated_by := auth.uid();
  new.updated_at := clock_timestamp();
  return new;
end;
$function$
;

create or replace function public.bv_my_role() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 select jsonb_build_object('role_title',m.role_title,'responsibilities',m.responsibilities,'updated_at',m.updated_at) into result
 from public.beauty_voice_members m join auth.users u on lower(btrim(u.email))=m.email
 where u.id=auth.uid() and u.email_confirmed_at is not null and m.is_active;
 if result is null then raise exception '이용 중인 구성원만 수정할 수 있습니다.' using errcode='42501'; end if;
 return result;
end; $$;
create or replace function public.bv_save_my_role(p_role_title text,p_responsibilities text,p_updated_at timestamptz) returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid; result jsonb;
begin
 p_role_title:=nullif(btrim(p_role_title),'');p_responsibilities:=nullif(btrim(p_responsibilities),'');
 if length(p_role_title)>80 or length(p_responsibilities)>500 then raise exception '담당 역할은 80자, 담당 업무는 500자 이하로 입력해주세요.' using errcode='23514'; end if;
 select m.id into target from public.beauty_voice_members m join auth.users u on lower(btrim(u.email))=m.email
 where u.id=auth.uid() and u.email_confirmed_at is not null and m.is_active for update of m;
 if target is null then raise exception '이용 중인 구성원만 수정할 수 있습니다.' using errcode='42501'; end if;
 update public.beauty_voice_members set role_title=p_role_title,responsibilities=p_responsibilities where id=target and updated_at=p_updated_at;
 if not found then raise exception '정보가 변경되었습니다. 다시 불러온 후 수정해주세요.' using errcode='40001'; end if;
 return public.bv_my_role();
end; $$;
revoke all on function public.bv_my_role(),public.bv_save_my_role(text,text,timestamptz) from public,anon;
grant execute on function public.bv_my_role(),public.bv_save_my_role(text,text,timestamptz) to authenticated;
notify pgrst,'reload schema';
commit;
