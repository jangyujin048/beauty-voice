-- 운영진 전용 구성원 정보. 기존 RLS/트리거/이메일과 익명 글은 그대로 유지합니다.
begin;
alter table public.beauty_voice_members
 add column if not exists full_name text,
 add column if not exists cohort smallint,
 add column if not exists level smallint;
-- NULL = 미등록, 0 = 해당 없음, 양수 = 기수 / Lv1~Lv5
alter table public.beauty_voice_members drop constraint if exists bv_member_name_valid;
alter table public.beauty_voice_members add constraint bv_member_name_valid
 check(full_name is null or (length(btrim(full_name)) between 1 and 80 and full_name=btrim(full_name)));
alter table public.beauty_voice_members drop constraint if exists bv_member_cohort_valid;
alter table public.beauty_voice_members add constraint bv_member_cohort_valid check(cohort between 0 and 999);
alter table public.beauty_voice_members drop constraint if exists bv_member_level_valid;
alter table public.beauty_voice_members add constraint bv_member_level_valid check(level between 0 and 5);
comment on column public.beauty_voice_members.full_name is '운영진이 등록한 관리용 이름. 익명 활동과 연결해 공개하지 않음.';
comment on column public.beauty_voice_members.cohort is 'NULL 미등록 / 0 해당 없음 / 1~999 기수';
comment on column public.beauty_voice_members.level is 'NULL 미등록 / 0 해당 없음 / 1~5 레벨';
notify pgrst, 'reload schema';
commit;
