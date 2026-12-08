# 매장 리더 표시 적용

## 적용 순서

1. 12·13번 라운지 SQL 적용 후, 앞서 만든 `14_bc_lounge_admin_groups.sql`을 아직 적용하지 않았다면 먼저 실행합니다.
2. Supabase SQL Editor에서 `supabase/migrations/20261208_bc_lounge_store_leaders.sql`(출력본 `15_bc_lounge_store_leaders.sql`) 전체 실행.
3. 프로젝트에서 `npm run build` → GitHub Desktop 커밋 → Push origin → Vercel Ready 확인. 기존 빈 `App_tab_login_required.jsx`는 체크 해제합니다.
4. 운영진 → 구성원 관리 → 해당 구성원 ‘정보 수정’ → ‘매장 리더’ 체크 → 정보 수정 저장.
5. BC 라운지를 새로고침합니다. PC에서는 해당 매장 가장 왼쪽, 모바일에서는 가장 위에 표시됩니다.

## 정렬과 권한

- 매장 그룹: 매장 리더 우선 → 레벨 높은 순 → 기수 낮은 순 → 이름 가나다·알파벳순.
- 운영진 그룹: 레벨 높은 순 → 기수 낮은 순 → 이름순. 매장 리더 우선 정렬과 배지는 적용하지 않습니다.
- 리더가 여러 명이면 리더끼리도 레벨 → 기수 → 이름 기준으로 정렬됩니다.
- 기존 구성원은 기본적으로 리더가 아닙니다. ‘리더’라고 적힌 역할 문구로 자동 판정하지 않습니다.
- 체크는 조직도 표시 정보이며 운영진 권한을 부여하지 않습니다. 수정은 기존 운영진 전용 구성원 관리 권한을 따릅니다.
- 이용 중지/이용 재개 시 리더 표시 정보는 보존합니다. 소속 변경 시에도 체크 상태가 유지되므로 이동한 매장에서의 역할에 맞게 확인해주세요.
- 담당 역할과 담당 업무는 별도로 자유롭게 작성할 수 있습니다.

## 변경 파일과 검증

- `src/components/members/MemberManager.jsx`, `member-management.css`: 체크 항목과 목록 표시
- `src/services/memberService.js`: 리더 필드 조회·저장·검증
- `src/components/lounge/BCLounge.jsx`, `lounge.css`: 매장 리더 배지와 정렬 안내
- `supabase/migrations/20261208_bc_lounge_store_leaders.sql`: 리더 컬럼 및 조직도 조회 정렬
- 관련 DB·서비스·화면 테스트: 기본값, 우선 정렬, 운영진 그룹 정렬 유지, 체크 해제, 비운영진 수정 차단, 배지 범위 검증

로컬 테스트와 빌드를 확인했습니다. 실제 Supabase SQL 실행과 Vercel 배포는 아직 수행하지 않았습니다. 14번 이전 변경 파일도 함께 커밋해야 합니다. SQL은 15번을 마지막으로 적용해주세요.
