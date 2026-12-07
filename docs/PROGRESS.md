# PROGRESS: 진행 로그

새 세션은 이 파일과 `docs/TASKS.md`를 먼저 읽고 이어서 진행한다.

## 현재 위치

- 완료: T-001, T-002, T-003, T-004, T-005 (TASKS.md 상태 참고)
- 완료한 작업 메모: **T-004 하네스 구성**
  - [x] `/init`으로 `CLAUDE.md` 초안 생성 (아직 다듬기 전)
  - [x] CLAUDE.md 다듬기 (아래 "CLAUDE.md에 넣을 규칙"). 커밋 규칙은 자동화와 부딪힐 수 있어 넣지 않기로 함
  - [x] `.claude/settings.json`: 권한과 hooks 등록 (supabase MCP의 원격 변경 도구 deny 포함)
  - [x] hooks (아래 "hook 후보") → `.claude/hooks/guard.mjs`. 키 출력 명령은 출력을 파일로 보내지 않으면 차단
  - [x] `scripts/verify.sh` (`--full` 포함), `scripts/check-trace.mjs` (TEST_PLAN §2, §6). T-004 완료 조건만 구현하기로 함:
    - db, perf 단계와 `--e2e <파일>` 옵션은 그 테스트를 만드는 작업(T-010, T-027)에서 추가
    - gitleaks(시크릿 스캔, TEST_PLAN §1)는 아직 넣지 않음. 넣을 작업을 정해야 함 (후보: T-033 배포 전)
  - [x] 빈 상태에서 `scripts/verify.sh` 통과 (기본, `--full` 모두 통과 확인) → 사람 확인 → 커밋
- 다음: **T-010** profiles 테이블과 가입 트리거 (첫 개발 작업, 수동)
- T-010에서 할 것: db 테스트 실행 방법(vitest 설정)을 정하고 verify.sh에 db 단계 추가 (T-005 범위 밖이라 옮김)
- 그다음: T-010을 하며 반복 절차 관찰 → skills/agents → `scripts/execute.py`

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
