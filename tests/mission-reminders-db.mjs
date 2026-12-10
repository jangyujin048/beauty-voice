import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite }=await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db=new PGlite();
const ids=[1,2,3,4].map(n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`);
const [admin,a,b,paused]=ids;
const q=async(sql,args=[]) => (await db.query(sql,args)).rows;
const val=async(sql,args=[]) => Object.values((await q(sql,args))[0]||{})[0];
const login=async(id)=>db.exec(`reset role;set request.jwt.claim.sub='${id}';set role authenticated;`);
await db.exec(`
create role authenticated;create role anon;create role service_role;
create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create table admin_users(email text);create table beauty_voice_members(email text,store_id text,is_active boolean);
create function beauty_voice_can_use_site() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.beauty_voice_members m join auth.users u on m.email=lower(btrim(u.email)) where u.id=auth.uid() and u.email_confirmed_at is not null and m.is_active)$$;
create table notices(id text primary key);
create table bc_insights(id text primary key,store_id text);
create table beauty_voice_posts(id bigint primary key,user_id uuid);
create table beauty_voice_comments(id text primary key,post_id bigint,user_id uuid,is_admin boolean);
create table weekly_challenges(id text primary key,status text,target_store_ids text[],start_date date,end_date date);
grant usage on schema auth,public to authenticated,anon,service_role;
insert into auth.users values('${admin}','admin@example.com',now()),('${a}','a@example.com',now()),('${b}','b@example.com',now()),('${paused}','paused@example.com',now());
insert into admin_users values('admin@example.com');
insert into beauty_voice_members values('admin@example.com','operations',true),('a@example.com','hongdae',true),('b@example.com','seongsu',true),('paused@example.com','hongdae',false);
insert into notices values('historical');
`);

await db.exec(`alter table weekly_challenges add column created_at timestamptz default '2029-12-01';
create table weekly_challenge_comments(challenge_id text,user_id uuid);`);
for(const file of ['20261123_web_push.sql','20261210_admin_voice_push.sql']) await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
const migration=await readFile(new URL('../supabase/migrations/20261210_mission_reminders.sql',import.meta.url),'utf8');
const at=async(time)=>db.exec(migration.replaceAll('now()',`(timestamptz '2030-01-01 ${time}+09')`));
await at('09:59');await at('09:59');
for(let n=0;n<3;n++){await login(ids[n]);await val('select bv_push_subscribe($1,$2,$3)',[`https://fcm.googleapis.com/send/reminder${n}`,'B'.repeat(87),'A'.repeat(22)]);}
await db.exec(`reset role;update bv_push_subscriptions set created_at='2029-12-01';
insert into weekly_challenges(id,status,target_store_ids,start_date,end_date) values
('r7','active',array['hongdae'],'2029-12-01','2030-01-08'),
('r3','active',array['hongdae'],'2029-12-01','2030-01-04'),
('r1','active',array['hongdae'],'2029-12-01','2030-01-02'),
('closed','closed',array['hongdae'],'2029-12-01','2030-01-02'),
('future','active',array['hongdae'],'2030-01-02','2030-01-08'),
('late','active',array['hongdae'],'2029-12-01','2030-01-02');
update weekly_challenges set created_at='2030-01-01 10:01+09' where id='late';
insert into weekly_challenge_comments values('r3','${a}');`);
const rows=async()=>q("select d.source_id,d.kind,s.user_id from bv_push_deliveries d join bv_push_subscriptions s on s.id=d.subscription_id where d.kind in ('mission_7','mission_3','mission_1') order by d.source_id,s.user_id");
await db.exec('select bv_push_enqueue_reminders()');assert.equal((await rows()).length,0);
await at('10:00');await db.exec('select bv_push_enqueue_reminders();select bv_push_enqueue_reminders()');
assert.equal((await rows()).length,5); // r7 + r1: admin and a; r3: admin only
assert.equal((await rows()).filter(r=>r.source_id==='r3')[0].user_id,admin);
assert.ok((await rows()).every(r=>r.user_id!==b));
const sid=await val('select id from bv_push_subscriptions where user_id=$1',[a]);
await db.exec(`insert into weekly_challenge_comments values('r7','${a}')`);
assert.equal(await val("select bv_push_allowed($1,'mission_7','r7')",[sid]),false,'participation rechecked before delivery');
await db.exec("update weekly_challenges set end_date='2030-01-05' where id='r1'");
assert.equal(await val("select bv_push_allowed($1,'mission_1','r1')",[sid]),false,'deadline edits invalidate stale reminder');
await db.exec("update beauty_voice_members set is_active=false where email='a@example.com'");
assert.equal(await val("select bv_push_allowed($1,'mission_7','r7')",[sid]),false);
await login(b);await assert.rejects(db.exec('select bv_push_enqueue_reminders()'),e=>e.code==='42501');
await db.exec('reset role');
await at('11:00');await db.exec('select bv_push_enqueue_reminders()');assert.equal((await rows()).length,5);
await db.close();console.log('PASS: 10:00 KST 7/3/1-day reminders, participation, scopes, duplicates, late registration, closed/future missions, deadline change, membership and RPC protection');
