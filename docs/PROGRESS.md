# PROGRESS: 진행 로그

새 세션은 이 파일과 `docs/TASKS.md`를 먼저 읽고 이어서 진행한다.

## 현재 위치

- 완료: T-001, T-002, T-003, T-004, T-005, T-010 (TASKS.md 상태 참고)
- 완료한 작업 메모: **T-004 하네스 구성**
  - [x] `/init`으로 `CLAUDE.md` 초안 생성 (아직 다듬기 전)
  - [x] CLAUDE.md 다듬기 (아래 "CLAUDE.md에 넣을 규칙"). 커밋 규칙은 자동화와 부딪힐 수 있어 넣지 않기로 함
  - [x] `.claude/settings.json`: 권한과 hooks 등록 (supabase MCP의 원격 변경 도구 deny 포함)
  - [x] hooks (아래 "hook 후보") → `.claude/hooks/guard.mjs`. 키 출력 명령은 출력을 파일로 보내지 않으면 차단
  - [x] `scripts/verify.sh` (`--full` 포함), `scripts/check-trace.mjs` (TEST_PLAN §2, §6). T-004 완료 조건만 구현하기로 함:
    - db, perf 단계와 `--e2e <파일>` 옵션은 그 테스트를 만드는 작업(T-010, T-027)에서 추가
    - gitleaks(시크릿 스캔, TEST_PLAN §1)는 MVP에서 넣지 않기로 함 (2026-12-08). 시크릿 검사는 `tests/unit/secrets.test.ts`가 맡는다
  - [x] 빈 상태에서 `scripts/verify.sh` 통과 (기본, `--full` 모두 통과 확인) → 사람 확인 → 커밋
- 다음: `python3 scripts/execute.py`로 자동 작업 실행 (T-011부터). 로컬 Supabase를 켜고, 작업 트리가 깨끗해야 한다
  - 보안 리뷰가 필요한 작업은 verify 통과 뒤 `logs/T-xxx-review.md`를 쓰고 커밋 없이 멈춘다 → 사람이 확인·반영·커밋
- 결정(2026-12-07): 절차가 이 규모에 비해 무거워서 skills/agents 단계는 건너뛰고 최소 execute.py로 바로 자동화한다

### 다음 작업에 넘기는 메모

- T-033: db 테스트가 만든 사용자(`t010-*`, `t020-*` 등)를 지우지 않아 로컬 DB에 쌓인다. 관리자 화면 빈 상태 e2e가 이 때문에 unit으로만 확인됨. 로컬 전용이라 `db reset`으로 비운다 (T-030)
- T-033: 배포 런타임(Vercel)의 Node가 `URL.parse`를 지원하는지(22 이상), 배포 DB에서 `\s` 공백 판정이 로컬과 같은지 확인한다 (T-020)
- T-03x: `profiles.email`은 사용자가 이메일을 바꿔도 갱신되지 않는다. 권한 판단에 쓰지 않는다
- T-014: `/pending`, `/denied` 화면(UI_DESIGN §4.2, §4.3)에 [로그아웃] 버튼을 붙인다. T-013은 로그아웃 액션이 없어 버튼을 넣지 않았다
- T-013: `src/proxy.ts`에서 서버 클라이언트를 만들 때도 `cookieOptions: { httpOnly: true }`를 준다. 빠뜨리면 세션 갱신 때 HttpOnly가 아닌 쿠키가 다시 써진다 (T-011 리뷰)
- T-033: 관리자 자동 승인(로그인 콜백)은 자동 테스트가 없다. 배포 후 실제 구글 로그인으로 확인한다 (T-012 리뷰)

### T-010에서 관찰한 것 (skill, agent, execute.py 재료)

- 반복 절차: 완료 조건 확인 → 범위 밖 파일이 필요하면 먼저 질문 → db 테스트 먼저 작성 → 실패 이유 확인(연결 실패가 아니라 테이블 없음) → `npx supabase migration new` → DATA_MODEL SQL 작성 → `db reset` → 통과 → `verify.sh` → advisors → 서브에이전트 보안 리뷰 → 반영 → 커밋
- `db reset` 직후 곧바로 테스트하면 서비스가 덜 떠서 실패한다. `db reset`도 storage 준비 확인 시간 초과로 exit 1을 낼 때가 있다(마이그레이션과 시드는 적용됨). 자동화에는 "준비될 때까지 대기"가 필요하다
- Docker가 멈추면 남은 컨테이너 이름 충돌로 `supabase start`가 실패한다. `npx supabase stop` 후 다시 시작하면 된다
- API로 증명할 수 없는 보호 장치가 있다(트리거 함수의 실행 권한). 테스트 이름이 증명하는 것보다 많이 주장하지 않게 하고, 나머지는 리뷰에서 카탈로그로 확인한다
- 실행 구조 합의: TASKS.md는 하나로 두고, execute.py가 작업 하나씩 새 세션에 넘긴다. 완료 판정(verify.sh)과 상태 변경은 스크립트가 한다. 구현 세션과 리뷰 세션은 나눈다

## 작업 방식 (이 프로젝트에서 합의한 것)

- 단계마다 Claude가 초안을 쓰고 → 개발자가 검토·결정 → 확정 후 커밋. 커밋은 개발자 승인 후에만.
- 확정된 ADR 본문은 고치지 않는다. 바뀌면 새 ADR로 대체하거나 보완하고 상태 줄만 바꾼다.
- PRD는 고칠 수 있지만 §9 변경 이력을 남긴다. 요구사항 ID는 다시 매기지 않는다.
- 연습 목적이라 각 단계에서 "왜 이렇게 하는지"(실무 포인트)를 함께 설명한다.

## CLAUDE.md에 넣을 규칙 (T-004에서 반영)

- 타입 검사는 `npm run typecheck` (Next.js 생성 타입 때문에 `tsc` 단독 실행은 실패함)
- 환경 변수는 새 키 이름만 사용: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (ADR-0007). 인터넷 예제의 `ANON_KEY`/`SERVICE_ROLE_KEY`를 따라 하지 않는다.
- 인가 판단은 `getUser()`만, 로그인 제공자는 `app_metadata`에서 읽는다 (S-1, S-2)
- 테스트 이름은 ID로 시작 (`[NFR-7] ...`), 테스트를 느슨하게 고쳐서 통과시키지 않는다 (TEST_PLAN §2, §7)
- 의존성 충돌을 `--force` / `--legacy-peer-deps`로 덮지 않는다 (T-001에서 실제로 겪음: 원인은 `@types/node` 버전)
- 완료 기준은 `scripts/verify.sh` 통과
- 작업 범위는 TASKS.md의 "범위" 필드 안으로 제한

## hook 후보 (SECURITY S-17, S-18 + 실제 사례)

- `.env*` 읽기·출력 차단 (`.env.example` 제외) — S-17
- 원격 Supabase를 바꾸는 명령 차단 (`supabase link`, `db push`, `--linked` 등) — S-18
- 비밀 값을 화면에 그대로 출력하는 명령 차단 또는 경고 (예: `supabase start`/`status`의 키 출력). **T-002에서 실제로 로컬 키가 대화에 출력된 사례가 있음** (모든 로컬 설치가 같은 공개 기본값이라 피해는 없음)
- `NEXT_PUBLIC_`이 붙은 비밀 값 이름 차단 — S-15

## 환경 메모

- Docker Desktop을 켜야 로컬 Supabase가 동작한다. `~/.zshrc`에 Docker CLI 경로를 추가함 (새 터미널부터 적용). 그 전 셸에서는 `export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"` 필요.
- `.env.local`은 `npx supabase status -o json` 결과로 생성 (값을 화면에 출력하지 않음). `ADMIN_EMAIL=admin@example.com` (로컬 테스트용).
- 클라우드 Supabase 프로젝트는 아직 없다. 배포(T-033) 때 만든다.

## 로그

| 날짜 | 내용 |
|---|---|
| 2026-12-07 | PRD, ARCH, ADR-0001~0007, DATA_MODEL, SECURITY, UI_DESIGN, TEST_PLAN, TASKS 작성. 설계 리뷰(서브에이전트) 반영. T-001~003 완료. T-004 시작(CLAUDE.md 초안) |
| 2026-12-07 | T-004 완료: CLAUDE.md 규칙, settings.json(권한, hook), guard.mjs, verify.sh, check-trace.mjs. 범위를 T-004 완료 조건으로 줄임(gitleaks, db/perf 단계는 뒤로) |
| 2026-12-07 | T-005 완료: seed.sql(시드 사용자 5명, 관리 API 대신 SQL), tests/helpers(db, e2e 로그인 헬퍼). 서브에이전트 보안 리뷰 반영(SECURITY §5 체크리스트 3줄, 테스트는 로컬 주소에서만) |
| 2026-12-07 | T-010 완료: profiles 마이그레이션 2개, db 테스트 7개, vitest.db.config.ts, verify.sh db 단계. 보안 리뷰 반영(권한 revoke all, 트리거 테스트 이름 축소), hook에 `--remote` 추가 |
| 2026-12-07 | 최소 `scripts/execute.py` 작성 (작업 하나씩 새 세션, verify 재시도 3회, 범위 검사, 보안 리뷰 작업은 리뷰 보고서 후 멈춤). skills/agents 단계 생략 |
| 2026-12-07 | T-011 완료 (execute.py 첫 실행, 1회 시도로 verify 통과). 리뷰 반영: SECURITY §5 이메일 변경 확인, ADMIN_EMAIL 빈 값 테스트 강화 |
| 2026-12-07 | T-012 완료 (execute.py, 1회 시도로 verify 통과). 리뷰가 S-6 우회(`/.//evil.com`)를 찾음 → 테스트 추가·실패 확인 후 수정. 관리자 자동 승인 실패 로그 추가 |
| 2026-12-07 | T-013 완료 (execute.py, 1회 시도로 verify 통과, T-011 메모의 httpOnly를 세션이 스스로 반영). 리뷰 반영: 토큰 갱신 응답에 캐시 금지 헤더, `/auth/callback`만 통과, 시드 상태를 seed.sql로 옮기고 e2e의 DB 변경 제거. execute.py가 PROGRESS의 작업별 메모를 프롬프트에 넣도록 수정 |
| 2026-12-07 | T-014 완료 (execute.py, 1회 시도로 verify 통과). 범위 칸이 경로가 아니어서 범위 검사에 걸려 멈춤 → 사람이 변경 확인 후 범위 보정·커밋. 자동 실행은 수동 작업 T-015 앞에서 멈춤 |
| 2026-12-07 | TASKS 재구성: 남은 14개 → 5개 (T-015, T-020 DB+검증, T-023 화면, T-030 관리자 승인, T-033). NFR-6 성능 테스트는 MVP 이후 (PRD §9) |
| 2026-12-07 | T-015 M1 마무리: 분기 로직을 `src/lib/routing.ts`로 빼고 unit 테스트(rejected, 프로필 없음 포함), S-8 lint 규칙(admin.ts import 제한), NFR-3 비밀 값 스캔 테스트(gitleaks 대신). verify --full과 M1 추적성 통과 |
| 2026-12-08 | T-020 완료 (execute.py, 1회 시도로 verify 통과). 리뷰 낮음 3건·참고 1건은 리뷰 보고서와 결정을 넘긴 새 `claude -p` 세션이 반영 (제목 원래 길이 200자, 공백 판정 `\s`로 통일, insert는 `url, title, tags` 컬럼만, 함수 실행 권한 anon 회수). 카탈로그로 권한 확인 |
| 2026-12-08 | T-023 첫 실행은 구현·리뷰 세션이 모두 사용 한도에 걸려 빈 결과였는데, verify.sh(e2e 제외)가 통과해 "리뷰 후 멈춤"으로 보임. execute.py 수정: 세션 실패(종료 코드, 빈 출력, 한도 메시지) 감지, 바뀐 e2e 파일도 판정에 포함 |
| 2026-12-08 | T-023 완료 (execute.py 재실행, 1회 시도로 verify와 바뀐 e2e 통과). 리뷰 반영(새 세션): S-4는 Server Action unit 테스트(mock, 확인을 지우면 실패함을 확인)로 증명, e2e는 [NFR-4]로 이름 축소 + DB로 carol 행 0개 확인, 삭제 직접 호출 e2e, layout title/lang. e2e 전체 22개 통과 |
| 2026-12-08 | T-030 완료 (execute.py, 1회 시도로 verify와 바뀐 e2e 통과). 리뷰 반영(새 세션): 관리자 액션도 본인 approved 확인(S-4 unit, 지우면 실패 확인), e2e 이름 [S-3]로 정리, alice의 /admin 응답에 다른 사용자 이메일 없음 e2e. e2e 전체 30개 통과 |
| 2026-12-08 | T-033 1단계(로컬 마무리): db reset 후 `verify.sh --full` 통과 (unit 122, db 65, e2e 30). 전체 추적성(M0~M3, ID 23개)은 T-033을 임시로 done으로 바꿔 돌려 통과 확인. gitleaks는 넣지 않기로 함 |
| 2026-12-08 | 배포 전 수정: 세션 쿠키에 `secure`가 없었음(`@supabase/ssr` 기본값에 없음). proxy와 server 클라이언트에 `secure: NODE_ENV === "production"` 추가. `verify.sh --full` 통과. Secure 속성은 배포 후 수동 확인 (NFR-5) |
| 2026-12-08 | 배포(Vercel `link-box-one.vercel.app`, 클라우드 Supabase). 사고 2건: ① `NEXT_PUBLIC_SUPABASE_URL`에 `/rest/v1`이 붙어 로그인 실패, Supabase URL Configuration 누락으로 localhost로 리다이렉트 ② 클라우드는 기본 권한을 자동으로 주지 않아 `service_role`의 profiles 권한, `authenticated`의 함수 실행 권한이 없어 42501 (SQL Editor에서 grant로 해결). 마이그레이션 `20261208063345_grants_match_cloud`로 저장소에 기록하고 로컬도 같은 권한만 갖게 함. `tests/db/grants.test.ts` (grant를 빼면 실패함을 확인). 운영 DB의 마이그레이션은 CLI가 아니라 SQL Editor로 적용해서 마이그레이션 기록이 없다 |
| 2026-12-08 | 권한 마이그레이션 검증: lint·typecheck·unit 122·db 68 통과. e2e는 머신 부하(load 16, 8코어)로 매번 다른 2건이 시간 초과 → 실패한 3개 파일을 `--workers=1`로 다시 돌려 21개 통과. 권한 오류(42501)는 없었음 |
