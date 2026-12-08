# 구성원 이름·기수·레벨 적용 안내

1. Supabase SQL Editor에서 supabase/migrations/20261208_member_identity.sql 전체를 먼저 실행합니다.
2. 프로젝트에서 npm run build를 실행합니다.
3. GitHub Desktop에서 변경 사항을 커밋하고 Push origin 합니다. 빈 App_tab_login_required.jsx는 제외합니다.
4. Vercel Production 배포가 Ready이면 운영진 → 구성원 관리에서 기존 계정의 정보 수정을 누릅니다.
5. 이름·기수·레벨을 입력하고 저장합니다. 이름/이메일 검색, 매장/기수/레벨 필터로 확인합니다.

이름은 80자 이하, 기수는 1~999, 레벨은 Lv1~Lv5입니다. 미등록과 해당 없음을 따로 선택할 수 있습니다. 기존 계정은 모두 미등록 상태로 보존되며 재등록할 필요가 없습니다.

새 정보는 운영진 전용 구성원 테이블에만 저장됩니다. 기존 RLS, 권한 판별, 익명 글/댓글, Google 로그인 정보 표시는 바꾸지 않습니다. BC 라운지 공개 기능은 아직 추가하지 않았습니다.

변경 파일:
- src/components/members/MemberManager.jsx
- src/components/members/member-management.css
- src/services/memberService.js
- supabase/migrations/20261208_member_identity.sql
- tests/store-members-service.mjs
- tests/member-identity-db.mjs

검증: 프로덕션 빌드, 서비스 테스트, 독립 PostgreSQL 호환 엔진에서 SQL 재실행/기존 계정 보존/제약 조건/운영진 전용 정책 유지 확인. 실제 Supabase 적용과 PC·모바일 실기기 동작은 배포 후 확인해야 합니다.
