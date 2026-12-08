import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(
  process.env.PGLITE_MODULE || "@electric-sql/pglite"
);
const db = new PGlite();
const a = "00000000-0000-0000-0000-000000000001",
  b = "00000000-0000-0000-0000-000000000002";
const ma = "10000000-0000-0000-0000-000000000001",
  mb = "10000000-0000-0000-0000-000000000002";
await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
create table auth.users(id uuid,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create table beauty_voice_stores(id text primary key,name text,sort_order int default 0);
create table beauty_voice_members(id uuid primary key,email text,store_id text,is_active boolean,full_name text,cohort smallint,level smallint);
create function beauty_voice_can_reply_official() returns boolean language sql as $$ select coalesce(current_setting('test.admin',true),'false')='true' $$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;grant usage on schema storage,auth to anon,authenticated;grant all on storage.objects to anon,authenticated;
create policy legacy_broad on storage.objects for all to public using(true) with check(true);
insert into auth.users values('${a}','a@example.test',now()),('${b}','b@example.test',now());
insert into beauty_voice_stores(id,name) values('store','매장');
insert into beauty_voice_members values('${ma}','a@example.test','store',true,'가나다',7,1),('${mb}','b@example.test','store',true,'라마바',6,5);
`);
const sql = await readFile(
  new URL("../supabase/migrations/20261208_bc_lounge.sql", import.meta.url),
  "utf8",
);
await db.exec(sql);
await db.exec(sql);
const orgSql = await readFile(
  new URL(
    "../supabase/migrations/20261208_bc_lounge_organization.sql",
    import.meta.url,
  ),
  "utf8",
);
await db.exec(orgSql);
await db.exec(orgSql);
await db.exec(`alter table beauty_voice_members enable row level security;
grant select,update on beauty_voice_members to authenticated;
create policy admin_only on beauty_voice_members for all to authenticated using(beauty_voice_can_reply_official()) with check(beauty_voice_can_reply_official());
update beauty_voice_members set role_title='교육 담당',responsibilities='신규 BC 교육' where id='${ma}';`);
await assert.rejects(
  db.exec("update beauty_voice_members set role_title=repeat('x',81)"),
  (e) => e.code === "23514",
);
async function as(id, admin = false) {
  await db.exec(
    `reset role;set test.uid='${id}';set test.admin='${admin}';set role authenticated;`,
  );
}
async function rpc(fn, args = []) {
  return (
    await db.query(
      `select public.${fn}(${args.map((_, i) => "$" + (i + 1)).join(",")}) result`,
      args,
    )
  ).rows[0].result;
}
await as(a);
let organization = await rpc("bv_lounge_organization");
assert.equal(organization[0].members.length, 2);
assert.equal(organization[0].members[0].role_title, "교육 담당");
assert.equal(organization[0].members[0].has_profile, false);
assert.equal(JSON.stringify(organization).includes("email"), false);
await db.exec("update beauty_voice_members set role_title='forged'");
assert.equal(
  (await rpc("bv_lounge_organization"))[0].members[0].role_title,
  "교육 담당",
);
assert.deepEqual(await rpc("bv_lounge_directory"), []);
await assert.rejects(
  db.query("select * from bv_lounge_profiles"),
  (e) => e.code === "42501",
);
await db.query("insert into storage.objects(bucket_id,name) values($1,$2)", [
  "bc-lounge-photos",
  ma + "/photo.jpg",
]);
let mine = await rpc("bv_lounge_save", [
  "소개",
  "컬러",
  "반가워요",
  ma + "/photo.jpg",
  true,
  null,
]);
assert.equal(mine.name, "가나다");
assert.equal(mine.published, true);
await assert.rejects(
  rpc("bv_lounge_save", ["소개", "", "", null, true, null]),
  (e) => e.code === "40001",
);
await as(b);
let rows = await rpc("bv_lounge_directory");
assert.equal(rows.length, 1);
assert.equal(JSON.stringify(rows).includes("email"), false);
assert.equal(JSON.stringify(rows).includes(a), false);
assert.equal((await db.query("select * from storage.objects")).rows.length, 1);
await assert.rejects(
  db.query("insert into storage.objects(bucket_id,name) values($1,$2)", [
    "bc-lounge-photos",
    ma + "/fake.jpg",
  ]),
  (e) => e.code === "42501",
);
await assert.rejects(
  rpc("bv_lounge_save", ["hi", "", "", ma + "/photo.jpg", true, null]),
  (e) => e.code === "42501",
);
await assert.rejects(rpc("bv_lounge_welcome", [ma]), (e) => e.code === "42501");
let other = await rpc("bv_lounge_save", ["반가워요", "", "", null, true, null]);
await rpc("bv_lounge_welcome", [ma]);
rows = await rpc("bv_lounge_directory");
assert.equal(rows.find((p) => p.id === ma).welcome_count, 1);
await rpc("bv_lounge_welcome", [ma]);
rows = await rpc("bv_lounge_directory");
assert.equal(rows.find((p) => p.id === ma).welcome_count, 0);
await rpc("bv_lounge_comment_save", [ma, "안녕하세요", null, null]);
let comments = await rpc("bv_lounge_comments", [ma]);
assert.equal(comments.length, 1);
let comment = comments[0];
assert.equal(comment.mine, true);
await as(a);
await assert.rejects(
  rpc("bv_lounge_comment_save", [ma, "forged", comment.id, comment.updated_at]),
  (e) => e.code === "42501",
);
await assert.rejects(
  rpc("bv_lounge_comment_delete", [comment.id]),
  (e) => e.code === "42501",
);
await rpc("bv_lounge_save", [
  "소개",
  "",
  "",
  ma + "/photo.jpg",
  false,
  mine.updated_at,
]);
await as(b);
assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
organization = await rpc("bv_lounge_organization");
assert.equal(organization[0].members.length, 2);
assert.equal(
  organization[0].members.find((m) => m.id === ma).avatar_path,
  null,
);
assert.equal(
  organization[0].members.find((m) => m.id === ma).has_profile,
  false,
);
await assert.rejects(
  rpc("bv_lounge_comments", [ma]),
  (e) => e.code === "42501",
);
await assert.rejects(rpc("bv_lounge_hide", [ma]), (e) => e.code === "42501");
await as(a, true);
await rpc("bv_lounge_comment_delete", [comment.id]);
await rpc("bv_lounge_hide", [mb]);
assert.deepEqual(await rpc("bv_lounge_directory"), []);
await db.exec(
  `reset role;update beauty_voice_members set is_active=false where id='${ma}';set role authenticated;`,
);
assert.equal(await rpc("bv_lounge_me"), null);
await assert.rejects(rpc("bv_lounge_directory"), (e) => e.code === "42501");
await db.exec("reset role;set role anon;");
await assert.rejects(rpc("bv_lounge_directory"), (e) => e.code === "42501");
await assert.rejects(rpc("bv_lounge_organization"), (e) => e.code === "42501");
await as(b);
organization = await rpc("bv_lounge_organization");
assert.equal(organization[0].members.length, 1);
assert.equal(organization[0].members[0].id, mb);
// Upgrade an existing installation: preserve profiles and add admin membership projection.
await db.exec(`reset role;create table admin_users(email text);
insert into admin_users values(' B@EXAMPLE.TEST '),('b@example.test');
insert into beauty_voice_stores(id,name) values('operations','운영진');
insert into beauty_voice_members(id,email,store_id,is_active,full_name,cohort,level) values
 ('20000000-0000-0000-0000-000000000001','c@example.test','store',true,'Beta',2,5),
 ('20000000-0000-0000-0000-000000000002','d@example.test','store',true,'alpha',2,5),
 ('20000000-0000-0000-0000-000000000003','e@example.test','store',true,'First',1,4),
 ('20000000-0000-0000-0000-000000000004','f@example.test','store',true,'Unset',0,5),
 ('20000000-0000-0000-0000-000000000005','g@example.test','store',true,'NoLevel',1,null);`);
const upgrade=await readFile(new URL('../supabase/migrations/20261208_bc_lounge_admin_groups.sql',import.meta.url),'utf8');
await db.exec(upgrade);await db.exec(upgrade);await as(b);
organization=await rpc('bv_lounge_organization');
const storeGroup=organization.find(g=>g.id==='store'),adminGroup=organization.find(g=>g.id==='operations');
assert.deepEqual(storeGroup.members.map(m=>m.name),['alpha','Beta','라마바','Unset','First','NoLevel']);
assert.equal(adminGroup.members.length,1);assert.equal(adminGroup.members[0].id,mb);
assert.equal(adminGroup.members[0].store_name,'매장');assert.equal(adminGroup.members[0].store_id,'store');
assert.equal(JSON.stringify(organization).includes('email'),false);
assert.equal(adminGroup.members[0].has_profile,false); // privacy preserved after prior hide
await db.exec("reset role;delete from admin_users;set role authenticated;");
organization=await rpc('bv_lounge_organization');assert.equal(organization.find(g=>g.id==='operations').members.length,0);
assert.ok(organization.find(g=>g.id==='store').members.some(m=>m.id===mb));
await db.exec("reset role;insert into admin_users values('a@example.test');set role authenticated;");
assert.equal((await rpc('bv_lounge_organization')).find(g=>g.id==='operations').members.length,0); // paused admin
await db.exec('reset role;set role anon;');await assert.rejects(rpc('bv_lounge_organization'),e=>e.code==='42501');
await db.exec('reset role;');
const leaderSql=await readFile(new URL('../supabase/migrations/20261208_bc_lounge_store_leaders.sql',import.meta.url),'utf8');
await db.exec(leaderSql);await db.exec(leaderSql);
assert.equal((await db.query('select count(*)::int n from beauty_voice_members where is_store_leader')).rows[0].n,0);
await db.exec("update beauty_voice_members set is_store_leader=true where full_name='First';insert into admin_users values('b@example.test'),('e@example.test');");
await as(b);organization=await rpc('bv_lounge_organization');
assert.equal(organization.find(g=>g.id==='store').members[0].name,'First');
assert.deepEqual(organization.find(g=>g.id==='operations').members.map(m=>m.name),['라마바','First']);
await db.exec("update beauty_voice_members set is_store_leader=true where full_name='Beta'");
assert.equal((await rpc('bv_lounge_organization')).find(g=>g.id==='store').members.find(m=>m.name==='Beta').is_store_leader,false);
await db.exec("reset role;update beauty_voice_members set is_store_leader=false where full_name='First';set role authenticated;");
assert.equal((await rpc('bv_lounge_organization')).find(g=>g.id==='store').members[0].name,'alpha');
await db.close();
console.log('PASS: leader default false, store-only precedence, admin group unchanged, unauthorized edits blocked, uncheck restores order');
console.log('PASS: admin dual membership without duplicate rows, actual store preserved, level/cohort/name order, revocation and paused exclusion');
console.log(
  "PASS: idempotency, opt-in, concurrency, identity privacy, photo RLS, welcome toggles, comment ownership, moderation, paused and anonymous denial",
);
