-- Apply after 18_admin_voice_push.sql. Reuse existing once-per-minute worker.
begin;
alter table public.bv_push_deliveries drop constraint if exists bv_push_deliveries_kind_check;
alter table public.bv_push_deliveries add constraint bv_push_deliveries_kind_check
 check(kind in ('notice','reply','mission','insight','new_voice','mission_7','mission_3','mission_1'));
create index if not exists bv_mission_participant_lookup on public.weekly_challenge_comments(challenge_id,user_id);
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
 if k in ('mission_7','mission_3','mission_1') then
  return s.missions and exists(select 1 from public.weekly_challenges c
   where c.id::text=source and c.status='active'
   and c.start_date <= (now() at time zone 'Asia/Seoul')::date
   and c.end_date = (now() at time zone 'Asia/Seoul')::date + split_part(k,'_',2)::integer
   and (now() at time zone 'Asia/Seoul')::time >= time '10:00'
   and (admin or cardinality(c.target_store_ids)=0 or store=any(c.target_store_ids))
   and not exists(select 1 from public.weekly_challenge_comments r where r.challenge_id=c.id and r.user_id=uid));
 end if;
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

create or replace function public.bv_push_enqueue_reminders()
returns void language plpgsql security definer set search_path='' as $$
begin
 -- Only today's milestone after 10:00 KST. Never catch up earlier days.
 insert into public.bv_push_deliveries(subscription_id,kind,source_id,due_at)
 select s.id,'mission_'||days.n,c.id::text,
 ((c.end_date-days.n)+time '10:00') at time zone 'Asia/Seoul'
 from public.weekly_challenges c cross join (values(7),(3),(1)) days(n)
 cross join public.bv_push_subscriptions s
 where c.status='active' and c.end_date-days.n=(now() at time zone 'Asia/Seoul')::date
 and c.start_date <= (now() at time zone 'Asia/Seoul')::date
 and (now() at time zone 'Asia/Seoul')::time >= time '10:00'
 -- Missions/devices added after the scheduled time wait for the next milestone.
 and c.created_at <= ((c.end_date-days.n)+time '10:00') at time zone 'Asia/Seoul'
 and s.created_at <= ((c.end_date-days.n)+time '10:00') at time zone 'Asia/Seoul'
 and public.bv_push_allowed(s.id,'mission_'||days.n,c.id::text)
 on conflict(subscription_id,kind,source_id) do nothing;
end $$;
revoke all on function public.bv_push_enqueue_reminders() from public,anon,authenticated;
create or replace function public.bv_push_claim()
returns table(id bigint,lease_token uuid) language plpgsql security definer set search_path='' as $$
begin
 perform public.bv_push_enqueue_reminders();
 update public.bv_push_deliveries d set due_at=greatest(d.created_at,c.start_date::timestamp at time zone 'Asia/Seoul')
 from public.weekly_challenges c where d.kind='mission' and d.source_id=c.id::text
 and d.state='pending' and d.attempts=0;
 update public.bv_push_deliveries d set state='cancelled',finished_at=now()
 where d.state in ('pending','sending') and (d.due_at < now()-interval '7 days' or d.attempts>=4)
 and (d.lease_until is null or d.lease_until<now());
 return query with candidates as (
 select d.id from public.bv_push_deliveries d where d.due_at<=now() and d.attempts<4
 and (d.state='pending' or (d.state='sending' and d.lease_until<now()))
 order by d.due_at,d.id limit 20 for update skip locked
 ) update public.bv_push_deliveries d set state='sending',attempts=d.attempts+1,
 lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes'
 from candidates c where c.id=d.id returning d.id,d.lease_token;
end $$;

notify pgrst,'reload schema';
commit;
