-- Prerequisite: 20261208_member_identity.sql. No existing members are auto-published.
begin;
create table if not exists public.bv_lounge_profiles (
 member_id uuid primary key references public.beauty_voice_members(id) on delete cascade,
 intro text not null default '' check(length(intro)<=120),
 interests text not null default '' check(length(interests)<=200),
 message text not null default '' check(length(message)<=600),
 avatar_path text,
 published boolean not null default false,
 first_published_at timestamptz,
 updated_at timestamptz not null default clock_timestamp()
);
create table if not exists public.bv_lounge_welcomes (
 target_id uuid not null references public.beauty_voice_members(id) on delete cascade,
 actor_id uuid not null references public.beauty_voice_members(id) on delete cascade,
 created_at timestamptz not null default now(),primary key(target_id,actor_id),check(target_id<>actor_id)
);
create table if not exists public.bv_lounge_comments (
 id uuid primary key default gen_random_uuid(),
 target_id uuid not null references public.beauty_voice_members(id) on delete cascade,
 actor_id uuid not null references public.beauty_voice_members(id) on delete cascade,
 content text not null check(length(btrim(content)) between 1 and 500),
 created_at timestamptz not null default now(),updated_at timestamptz not null default clock_timestamp()
);
create index if not exists bv_lounge_comments_target on public.bv_lounge_comments(target_id,created_at);
alter table public.bv_lounge_profiles enable row level security;
alter table public.bv_lounge_welcomes enable row level security;
alter table public.bv_lounge_comments enable row level security;
revoke all on public.bv_lounge_profiles,public.bv_lounge_welcomes,public.bv_lounge_comments from public,anon,authenticated;
-- Member IDs are distinct from auth user IDs. Never return email or auth user ID to the lounge.
create or replace function public.bv_lounge_member()
returns uuid language sql stable security definer set search_path='' as $$
 select m.id from public.beauty_voice_members m join auth.users u on lower(btrim(u.email))=m.email
 where u.id=auth.uid() and u.email_confirmed_at is not null and m.is_active;
$$;
create or replace function public.bv_lounge_visible(target uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.bv_lounge_profiles p join public.beauty_voice_members m on m.id=p.member_id
 where m.id=target and m.is_active and m.full_name is not null and p.published);
$$;
create or replace function public.bv_lounge_me()
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',m.id,'name',m.full_name,'store_id',m.store_id,'store_name',s.name,'cohort',m.cohort,'level',m.level,
 'intro',coalesce(p.intro,''),'interests',coalesce(p.interests,''),'message',coalesce(p.message,''),
 'avatar_path',p.avatar_path,'published',coalesce(p.published,false),'updated_at',p.updated_at)
 from public.beauty_voice_members m join public.beauty_voice_stores s on s.id=m.store_id
 left join public.bv_lounge_profiles p on p.member_id=m.id where m.id=public.bv_lounge_member();
$$;
create or replace function public.bv_lounge_directory()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.bv_lounge_member() is null then raise exception 'Active membership required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(item order by published_at desc,id) from (
 select m.id,p.first_published_at published_at,jsonb_build_object('id',m.id,'name',m.full_name,'store_id',m.store_id,'store_name',s.name,
 'cohort',m.cohort,'level',m.level,'intro',p.intro,'interests',p.interests,'message',p.message,'avatar_path',p.avatar_path,
 'first_published_at',p.first_published_at,'mine',m.id=public.bv_lounge_member(),
 'welcomed',exists(select 1 from public.bv_lounge_welcomes w where w.target_id=m.id and w.actor_id=public.bv_lounge_member()),
 'welcome_count',(select count(*) from public.bv_lounge_welcomes w where w.target_id=m.id and public.bv_lounge_visible(w.actor_id))) item
 from public.beauty_voice_members m join public.bv_lounge_profiles p on p.member_id=m.id
 join public.beauty_voice_stores s on s.id=m.store_id where public.bv_lounge_visible(m.id)
 ) rows),'[]'::jsonb);
end $$;
create or replace function public.bv_lounge_save(p_intro text,p_interests text,p_message text,p_avatar text,p_published boolean,p_version timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=public.bv_lounge_member(); saved uuid;
begin
 if me is null then raise exception 'Active membership required' using errcode='42501'; end if;
 if p_published and not exists(select 1 from public.beauty_voice_members where id=me and full_name is not null) then
  raise exception '운영진에게 이름 등록을 요청해주세요.' using errcode='23514'; end if;
 if p_published and length(btrim(coalesce(p_intro,'')))=0 then raise exception '한 줄 소개를 작성해주세요.' using errcode='23514'; end if;
 if p_avatar is not null and (split_part(p_avatar,'/',1)<>me::text or not exists(
  select 1 from storage.objects where bucket_id='bc-lounge-photos' and name=p_avatar)) then
  raise exception 'Invalid profile photo' using errcode='42501'; end if;
 insert into public.bv_lounge_profiles(member_id,intro,interests,message,avatar_path,published,first_published_at)
 values(me,btrim(coalesce(p_intro,'')),btrim(coalesce(p_interests,'')),btrim(coalesce(p_message,'')),p_avatar,coalesce(p_published,false),case when p_published then now() end)
 on conflict(member_id) do update set intro=excluded.intro,interests=excluded.interests,message=excluded.message,avatar_path=excluded.avatar_path,
 published=excluded.published,first_published_at=coalesce(public.bv_lounge_profiles.first_published_at,excluded.first_published_at),updated_at=clock_timestamp()
 where public.bv_lounge_profiles.updated_at=p_version returning member_id into saved;
 if saved is null then raise exception '다른 화면에서 정보가 변경됐어요. 새로고침 후 다시 시도해주세요.' using errcode='40001'; end if;
 return public.bv_lounge_me();
end $$;
create or replace function public.bv_lounge_welcome(p_target uuid)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=public.bv_lounge_member();
begin
 if me is null or not public.bv_lounge_visible(me) or not public.bv_lounge_visible(p_target) or me=p_target then
 raise exception '소개를 공개한 뒤 다른 구성원에게 인사해주세요.' using errcode='42501'; end if;
 -- Serialize same actor's toggles, including first insert.
 perform 1 from public.beauty_voice_members where id=me for update;
 delete from public.bv_lounge_welcomes where target_id=p_target and actor_id=me;
 if not found then insert into public.bv_lounge_welcomes(target_id,actor_id) values(p_target,me); end if;
end $$;
create or replace function public.bv_lounge_comments(p_target uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.bv_lounge_member() is null or not public.bv_lounge_visible(p_target) then raise exception 'Profile unavailable' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(item order by created_at,id) from (
 select c.id,c.created_at,jsonb_build_object('id',c.id,'name',m.full_name,'store_name',s.name,'content',c.content,
 'created_at',c.created_at,'updated_at',c.updated_at,'mine',c.actor_id=public.bv_lounge_member()) item
 from public.bv_lounge_comments c join public.beauty_voice_members m on m.id=c.actor_id
 join public.beauty_voice_stores s on s.id=m.store_id
 where c.target_id=p_target and public.bv_lounge_visible(c.actor_id) order by c.created_at desc,c.id limit 100
 ) rows),'[]'::jsonb);
end $$;
create or replace function public.bv_lounge_comment_save(p_target uuid,p_content text,p_id uuid default null,p_version timestamptz default null)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=public.bv_lounge_member();
begin
 if me is null or not public.bv_lounge_visible(me) or not public.bv_lounge_visible(p_target) then raise exception '소개를 공개한 뒤 댓글을 남겨주세요.' using errcode='42501'; end if;
 if p_id is null then
 insert into public.bv_lounge_comments(target_id,actor_id,content) values(p_target,me,btrim(coalesce(p_content,'')));
 else
 update public.bv_lounge_comments set content=btrim(coalesce(p_content,'')),updated_at=clock_timestamp()
 where id=p_id and target_id=p_target and actor_id=me and updated_at=p_version;
 if not found then raise exception '댓글 수정 권한이 없거나 변경된 댓글입니다.' using errcode='42501'; end if;
 end if;
end $$;
create or replace function public.bv_lounge_comment_delete(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if public.bv_lounge_member() is null then raise exception 'Active membership required' using errcode='42501'; end if;
 delete from public.bv_lounge_comments where id=p_id and (actor_id=public.bv_lounge_member() or public.beauty_voice_can_reply_official());
 if not found then raise exception '댓글 삭제 권한이 없거나 이미 삭제되었습니다.' using errcode='42501'; end if;
end $$;
create or replace function public.bv_lounge_hide(p_target uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.beauty_voice_can_reply_official() then raise exception 'Admin only' using errcode='42501'; end if;
 update public.bv_lounge_profiles set published=false,updated_at=clock_timestamp() where member_id=p_target;
end $$;
-- Separate private photo bucket. No public URL or auth-user-ID path.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('bc-lounge-photos','bc-lounge-photos',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
create or replace function public.bv_lounge_photo_access(path text,writing boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select public.bv_lounge_member() is not null and (
 split_part(path,'/',1)=public.bv_lounge_member()::text or
 (not writing and exists(select 1 from public.bv_lounge_profiles p where p.avatar_path=path and public.bv_lounge_visible(p.member_id)))
 );
$$;
-- Restrictive guards also constrain unrelated pre-existing permissive storage policies.
do $$ declare op text; predicate text; begin
 foreach op in array array['select','insert','update','delete'] loop
 predicate:=format('(bucket_id<>''bc-lounge-photos'' or public.bv_lounge_photo_access(name,%s))',case when op='select' then 'false' else 'true' end);
 execute format('drop policy if exists bv_lounge_photo_%s_guard on storage.objects',op);
 execute format('create policy bv_lounge_photo_%s_guard on storage.objects as restrictive for %s to public %s',op,op,
 case when op='insert' then 'with check ('||predicate||')' when op='update' then 'using ('||predicate||') with check ('||predicate||')' else 'using ('||predicate||')' end);
 execute format('drop policy if exists bv_lounge_photo_%s on storage.objects',op);
 predicate:=format('(bucket_id=''bc-lounge-photos'' and public.bv_lounge_photo_access(name,%s))',case when op='select' then 'false' else 'true' end);
 execute format('create policy bv_lounge_photo_%s on storage.objects for %s to authenticated %s',op,op,
 case when op='insert' then 'with check ('||predicate||')' when op='update' then 'using ('||predicate||') with check ('||predicate||')' else 'using ('||predicate||')' end);
 end loop;
end $$;
-- Explicit allowlist of RPCs; helper visibility cannot be queried as a member-ID oracle.
revoke all on function public.bv_lounge_member(),public.bv_lounge_visible(uuid),public.bv_lounge_me(),public.bv_lounge_directory(),public.bv_lounge_save(text,text,text,text,boolean,timestamptz),public.bv_lounge_welcome(uuid),public.bv_lounge_comments(uuid),public.bv_lounge_comment_save(uuid,text,uuid,timestamptz),public.bv_lounge_comment_delete(uuid),public.bv_lounge_hide(uuid),public.bv_lounge_photo_access(text,boolean) from public,anon,authenticated;
grant execute on function public.bv_lounge_me(),public.bv_lounge_directory(),public.bv_lounge_save(text,text,text,text,boolean,timestamptz),public.bv_lounge_welcome(uuid),public.bv_lounge_comments(uuid),public.bv_lounge_comment_save(uuid,text,uuid,timestamptz),public.bv_lounge_comment_delete(uuid),public.bv_lounge_hide(uuid) to authenticated;
grant execute on function public.bv_lounge_photo_access(text,boolean) to authenticated,anon;
notify pgrst,'reload schema';
commit;
