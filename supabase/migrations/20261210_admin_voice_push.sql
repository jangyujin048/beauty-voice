begin;
alter table public.bv_push_subscriptions add column if not exists new_voices boolean not null default false;
alter table public.bv_push_deliveries drop constraint if exists bv_push_deliveries_kind_check;
alter table public.bv_push_deliveries add constraint bv_push_deliveries_kind_check check(kind in ('notice','reply','mission','insight','new_voice'));
create or replace function public.bv_push_subscribe_v2(p_endpoint text,p_p256dh text,p_auth text,p_notices boolean,p_replies boolean,p_missions boolean,p_insights boolean,p_new_voices boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid; permitted boolean;
begin
 sid:=public.bv_push_subscribe(p_endpoint,p_p256dh,p_auth,p_notices,p_replies,p_missions,p_insights);
 select exists(select 1 from auth.users u join public.admin_users a on lower(btrim(a.email))=lower(btrim(u.email)) where u.id=auth.uid() and u.email_confirmed_at is not null) into permitted;
 update public.bv_push_subscriptions set new_voices=coalesce(p_new_voices,false) and permitted where id=sid;
 return sid;
end $$;
drop function public.bv_push_status(text);
create or replace function public.bv_push_status(p_endpoint text)
returns table(notices boolean,replies boolean,missions boolean,insights boolean,new_voices boolean)
language sql stable security definer set search_path='' as $$
 select s.notices,s.replies,s.missions,s.insights,s.new_voices from public.bv_push_subscriptions s
 where s.endpoint=p_endpoint and s.user_id=auth.uid() and public.beauty_voice_can_use_site();
$$;
create or replace function public.bv_push_allowed(sid uuid,k text,source text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare s public.bv_push_subscriptions; store text; admin boolean; uid uuid;
begin
 select * into s from public.bv_push_subscriptions where id=sid;
 if not found then return false; end if;
 select m.store_id,u.id,exists(select 1 from public.admin_users a where lower(btrim(a.email))=m.email)
 into store,uid,admin from auth.users u join public.beauty_voice_members m on m.email=lower(btrim(u.email))
 where u.id=s.user_id and u.email_confirmed_at is not null and m.is_active;
 if not found then return false; end if;
 case k
 when 'new_voice' then return admin and s.new_voices and exists(select 1 from public.beauty_voice_posts p where p.id::text=source);
 when 'notice' then return s.notices and exists(select 1 from public.notices n where n.id::text=source);
 when 'reply' then return s.replies and exists(select 1 from public.beauty_voice_comments c
  join public.beauty_voice_posts p on p.id=c.post_id where c.id::text=source and c.is_admin=true
  and p.user_id=uid and c.user_id is distinct from uid);
 when 'mission' then return s.missions and exists(select 1 from public.weekly_challenges c where c.id::text=source
  and c.status='active' and c.end_date >= (now() at time zone 'Asia/Seoul')::date
  and (admin or cardinality(c.target_store_ids)=0 or store=any(c.target_store_ids)));
 when 'insight' then return s.insights and exists(select 1 from public.bc_insights i where i.id::text=source
  and (admin or i.store_id is null or i.store_id=store));
 else return false;
 end case;
end $$;
create or replace function public.bv_push_enqueue()
returns trigger language plpgsql security definer set search_path='' as $$
declare k text; due timestamptz:=now();
begin
 case tg_table_name
 when 'beauty_voice_posts' then k:='new_voice';
 when 'notices' then k:='notice';
 when 'bc_insights' then k:='insight';
 when 'beauty_voice_comments' then
  if new.is_admin is distinct from true then return new; end if;
  k:='reply';
 when 'weekly_challenges' then
  k:='mission'; due:=greatest(now(),new.start_date::timestamp at time zone 'Asia/Seoul');
 else return new;
 end case;
 insert into public.bv_push_deliveries(subscription_id,kind,source_id,due_at)
 select s.id,k,new.id::text,due from public.bv_push_subscriptions s
 where public.bv_push_allowed(s.id,k,new.id::text) on conflict do nothing;
 return new;
end $$;

drop trigger if exists bv_push_enqueue on public.beauty_voice_posts;
create trigger bv_push_enqueue after insert on public.beauty_voice_posts for each row execute function public.bv_push_enqueue();
drop function public.bv_push_payload(bigint,uuid);
create or replace function public.bv_push_payload(p_id bigint,p_token uuid)
returns table(endpoint text,p256dh text,auth text,kind text,source_id text)
language sql stable security definer set search_path='' as $$
 select s.endpoint,s.p256dh,s.auth,d.kind,d.source_id from public.bv_push_deliveries d
 join public.bv_push_subscriptions s on s.id=d.subscription_id
 where d.id=p_id and d.lease_token=p_token and d.state='sending' and d.lease_until>now()
 and public.bv_push_allowed(s.id,d.kind,d.source_id)
 and (d.kind<>'mission' or exists(select 1 from public.weekly_challenges c
 where c.id::text=d.source_id and c.start_date <= (now() at time zone 'Asia/Seoul')::date));
$$;

revoke all on function public.bv_push_subscribe_v2(text,text,text,boolean,boolean,boolean,boolean,boolean),public.bv_push_status(text),public.bv_push_payload(bigint,uuid) from public,anon,authenticated;
grant execute on function public.bv_push_subscribe_v2(text,text,text,boolean,boolean,boolean,boolean,boolean),public.bv_push_status(text) to authenticated;
grant execute on function public.bv_push_payload(bigint,uuid) to service_role;
notify pgrst,'reload schema';
commit;
