# TASKS: Bookmarks 작업 목록

- 작성일: 2026-12-07
- 근거: [PRD §6 마일스톤](PRD.md), [ARCH §8](ARCH.md), [DATA_MODEL §5](DATA_MODEL.md), [TEST_PLAN](TEST_PLAN.md)

## 사용 규칙

이 파일은 사람과 자동화 스크립트(`scripts/execute.py`)가 **함께 읽는다.** 형식을 지킨다.

- 작업은 `### T-번호 제목` 제목으로 시작한다. 번호는 바꾸지 않는다. 작업을 추가할 때는 빈 번호를 쓴다.
- 각 작업은 아래 필드를 갖는다.

| 필드 | 값 | 의미 |
|---|---|---|
| 상태 | `todo` / `doing` / `done` / `blocked` | 자동화는 `todo` 중 의존이 모두 `done`인 첫 작업을 고른다 |
| 실행 | `자동` / `수동` | `수동`은 사람이 Claude와 대화하며 진행한다. 자동화는 건너뛴다 |
| 의존 | 작업 번호 목록 또는 `-` | 먼저 끝나야 하는 작업 |
| ID | 요구사항·보안 규칙 ID | 이 작업이 구현하고 테스트해야 하는 것 |
| 보안 리뷰 | `필요` / `-` | RLS, `security definer` 함수, 인증·인가 코드를 바꾸면 `필요` (S-19) |
| 범위 | 파일·폴더 | 이 작업에서 만들거나 고칠 곳. 범위 밖 파일은 고치지 않는다 |
| 완료 조건 | 목록 | 모두 만족해야 `done` |

- 모든 자동 작업의 공통 완료 조건: **`scripts/verify.sh` 통과**, 그리고 **ID마다 테스트가 최소 하나** 있음 (TEST_PLAN §2).
- 작업 크기 기준: 한 번의 자동 실행으로 끝낼 수 있는 크기. 크면 쪼갠다.

---

## M0. 준비

### T-001 프로젝트 골격 생성
- 상태: done
- 실행: 수동
- 의존: -
- ID: -
- 보안 리뷰: -
- 범위: 저장소 루트 (`package.json`, `src/`, 설정 파일)
- 완료 조건:
  - Next.js(App Router, TypeScript, Tailwind, ESLint)로 프로젝트 생성
  - Vitest, Playwright 설치. 빈 테스트 하나씩 통과
  - `.env.example` 작성 (값은 비움, ARCH §6의 변수 목록)

### T-002 로컬 Supabase 준비
- 상태: done
- 실행: 수동
- 의존: T-001
- ID: -
- 보안 리뷰: -
- 범위: `supabase/`
- 완료 조건:
  - `supabase init`, `supabase start`로 로컬 Supabase 실행
  - 로컬 설정에서만 이메일·비밀번호 로그인 켬 (TEST_PLAN §5)
  - `supabase db reset`이 오류 없이 동작

### T-003 스파이크: 불확실한 부분 확인
- 상태: done
- 실행: 수동
- 의존: T-002
- ID: -
- 보안 리뷰: -
- 범위: 임시 코드 (결과만 문서에 반영하고 코드는 지움)
- 완료 조건: 아래 세 가지를 확인하고, 결과에 따라 해당 문서를 고치거나 새 ADR을 씀
  - 시드 사용자의 로그인 제공자를 `google`로 설정하고, Playwright 브라우저에 세션을 넣을 수 있는가 → TEST_PLAN §5
  - `@supabase/ssr`로 세션 쿠키를 `HttpOnly`로 설정할 수 있는가 → ADR-0006 §7, NFR-5
  - 설치된 Next.js에서 미들웨어 파일 이름이 `middleware.ts`인가 `proxy.ts`인가 → ARCH §3
  - Supabase의 새 키 형식(`publishable` / `secret`)과 기존 키(`anon` / `service_role`) 중 무엇을 쓸 것인가 → ARCH §6, `.env.example`
- 결과:
  - 세션 주입: 가능. `app_metadata.provider = google` 시드 + 비밀번호 로그인 + `@supabase/ssr`이 만든 쿠키 사용 → TEST_PLAN §5
  - `HttpOnly`: 가능. 서버 클라이언트 `cookieOptions`로 설정 (기본값은 `false`) → ARCH §3
  - 미들웨어: `src/proxy.ts` (Next.js 16에서 이름 변경) → ARCH §3
  - 키: 새 키 채택 → ADR-0007
  - 덤: Server Action CSRF는 Next.js가 Origin/Host 비교로 막음 → SECURITY §4
  - 주의: Supabase CLI v3의 `status -o json`은 stderr를 버리거나(`2>/dev/null`) 파이프로 넘기면 stdout이 빌 때가 있다. stdout과 stderr를 모두 파일로 받는다

### T-004 하네스 구성
- 상태: done
- 실행: 수동
- 의존: T-003
- ID: -
- 보안 리뷰: -
- 범위: `CLAUDE.md`, `.claude/`, `scripts/`
- 완료 조건:
  - `/init`으로 CLAUDE.md 초안을 만들고, 문서의 핵심 규칙을 더해 다듬음
  - `.claude/settings.json`: 권한, hooks (SECURITY S-17, S-18)
  - `scripts/verify.sh` (`--full` 포함), `scripts/check-trace.mjs` (TEST_PLAN §2, §6)
  - 비어 있는 상태에서 `scripts/verify.sh` 통과

### T-005 테스트 시드와 세션 헬퍼
- 상태: done
- 실행: 수동
- 의존: T-004
- ID: -
- 보안 리뷰: 필요
- 범위: `supabase/seed.sql` 또는 `tests/helpers/`
- 완료 조건:
  - 시드 사용자 5명 생성 (DATA_MODEL §6). `profiles`가 아직 없으므로 사용자만 만들고 상태는 T-010 이후에 채움
  - db 테스트에서 "alice로 로그인한 클라이언트"를 얻는 헬퍼
  - e2e에서 시드 사용자로 로그인한 브라우저를 얻는 헬퍼 (T-003 결과 방식)

> M0는 모두 **수동**이다. 자동화를 믿으려면 먼저 하네스와 테스트 기반이 사람 손으로 검증되어 있어야 한다.

---

## M1. 로그인과 접근 제어

### T-010 profiles 테이블과 가입 트리거
- 상태: done
- 실행: 수동
- 의존: T-005
- ID: FR-7, NFR-8, S-7, S-9
- 보안 리뷰: 필요
- 범위: `supabase/migrations/`, `tests/db/`, `vitest.db.config.ts`, `scripts/verify.sh` (첫 db 테스트라 실행 설정과 verify.sh db 단계를 함께 만듦)
- 완료 조건:
  - DATA_MODEL §2와 같은 마이그레이션 (§5 순서 1, 2)
  - db 테스트: 가입 시 `pending` 생성, 본인 행만 읽힘, 자기 `status` 변경·행 추가·삭제 불가, 트리거 함수 직접 호출 불가, anon 읽기 불가

> T-010은 첫 개발 작업이므로 **수동**으로 한다. 여기서 반복되는 절차를 관찰해 skill과 agent를 만든다. (Phase 5, 6)

### T-011 Supabase 클라이언트와 인증 유틸
- 상태: todo
- 실행: 자동
- 의존: T-010
- ID: S-1, S-2, S-5
- 보안 리뷰: 필요
- 범위: `src/lib/supabase/server.ts`, `src/lib/supabase/admin.ts`, `src/lib/auth.ts`, `tests/unit/`
- 완료 조건:
  - `getUser()` 기반 현재 사용자·상태 조회 함수. 프로필이 없거나 오류면 접근 거부 상태를 돌려줌
  - 관리자 판별 함수: 이메일 정규화, 구글 제공자, 이메일 확인 조건 (ADR-0006 §2)
  - unit 테스트: 관리자 판별의 각 조건이 하나씩 빠질 때 `false`

### T-012 로그인 화면과 로그인 콜백
- 상태: todo
- 실행: 자동
- 의존: T-011
- ID: FR-1, S-6
- 보안 리뷰: 필요
- 범위: `src/app/login/`, `src/app/auth/callback/`, `tests/unit/`
- 완료 조건:
  - UI_DESIGN §4.1 화면과 상태
  - 콜백: 세션 생성, 관리자면 매 로그인 시 `approved`로 맞춤
  - 리다이렉트 대상 검사 함수와 unit 테스트 (`//evil.com`, `https://evil.com`, `/ok`)

### T-013 미들웨어와 상태별 화면
- 상태: todo
- 실행: 자동
- 의존: T-012
- ID: FR-7, S-5
- 보안 리뷰: 필요
- 범위: `src/proxy.ts`, `src/app/pending/`, `src/app/denied/`, `tests/e2e/`
- 완료 조건:
  - 세션 갱신, 상태별 분기 (ARCH §5, UI_DESIGN §3)
  - UI_DESIGN §4.2, §4.3 화면
  - e2e: 미로그인 → `/login`, carol(`pending`) → `/pending`, dave(`revoked`) → `/denied`

### T-014 로그아웃과 쿠키 속성
- 상태: todo
- 실행: 자동
- 의존: T-013
- ID: FR-1, NFR-5
- 보안 리뷰: -
- 범위: 로그아웃 Server Action, `tests/e2e/`
- 완료 조건:
  - 모든 화면의 로그아웃 버튼 동작
  - e2e: 세션 쿠키가 `HttpOnly`, `SameSite`를 가짐 (T-003 결과에 따름)

### T-015 M1 마무리
- 상태: todo
- 실행: 수동
- 의존: T-014
- ID: NFR-3
- 보안 리뷰: -
- 범위: -
- 완료 조건:
  - `scripts/verify.sh --full` 통과
  - 추적성 검사: M1의 모든 ID에 테스트 있음
  - 사람이 로컬에서 직접 화면 흐름 확인

---

## M2. 북마크

### T-020 bookmarks 테이블, 제약, RLS
- 상태: todo
- 실행: 자동
- 의존: T-015
- ID: FR-3, NFR-1, NFR-4, NFR-7, S-7, S-11
- 보안 리뷰: 필요
- 범위: `supabase/migrations/`, `tests/db/`
- 완료 조건:
  - DATA_MODEL §3 마이그레이션 (§5 순서 3, 4)
  - db 테스트: DATA_MODEL §6의 NFR-1, NFR-4, NFR-7, FR-3 항목 전부

### T-021 입력 검증과 링크 출력 검사
- 상태: todo
- 실행: 자동
- 의존: T-020
- ID: FR-2, FR-3, NFR-1, S-11, S-13
- 보안 리뷰: -
- 범위: `src/lib/validation.ts`, `tests/unit/`
- 완료 조건:
  - URL, 제목, 태그 검증과 태그 정규화 (PRD §3.1)
  - 링크 출력 전 스킴 검사 함수
  - unit 테스트는 T-020의 db 테스트와 **같은 입력 케이스**를 씀 (S-11)

### T-022 검색 함수
- 상태: todo
- 실행: 자동
- 의존: T-020
- ID: FR-5, NFR-7, S-10
- 보안 리뷰: 필요
- 범위: `supabase/migrations/`, `tests/db/`
- 완료 조건:
  - DATA_MODEL §4 `search_bookmarks` (§5 순서 5)
  - db 테스트: 제목 부분 일치, 태그 일치, `%`·`_` 이스케이프, 남의 북마크 미포함

### T-023 북마크 목록 화면
- 상태: todo
- 실행: 자동
- 의존: T-021
- ID: FR-4, NFR-2
- 보안 리뷰: -
- 범위: `src/app/(app)/page.tsx`, `tests/e2e/`
- 완료 조건:
  - UI_DESIGN §4.4 목록, 빈 상태, 관리자 링크(관리자에게만)
  - e2e: 최신순 표시, `<script>` 제목이 실행되지 않음

### T-024 북마크 추가
- 상태: todo
- 실행: 자동
- 의존: T-023
- ID: FR-2, FR-3, S-4
- 보안 리뷰: 필요
- 범위: `src/app/(app)/actions.ts`, `src/app/(app)/`, `tests/e2e/`
- 완료 조건:
  - 추가 Server Action: 사용자 확인 → 검증 → 저장
  - UI_DESIGN §4.4 추가 중·성공·입력 오류 상태
  - e2e: 추가 성공, 오류 메시지, carol이 Server Action을 직접 호출하면 거부

### T-025 북마크 삭제
- 상태: todo
- 실행: 자동
- 의존: T-024
- ID: FR-6
- 보안 리뷰: -
- 범위: `src/app/(app)/actions.ts`, `tests/e2e/`
- 완료 조건: 확인 후 삭제, e2e 테스트

### T-026 검색 화면
- 상태: todo
- 실행: 자동
- 의존: T-022, T-023
- ID: FR-5
- 보안 리뷰: -
- 범위: `src/app/(app)/`, `tests/e2e/`
- 완료 조건: `/?q=` 검색, 결과 없음 상태, 검색 지우기, 태그 클릭 검색. e2e 테스트

### T-027 성능 테스트
- 상태: todo
- 실행: 자동
- 의존: T-022
- ID: NFR-6
- 보안 리뷰: -
- 범위: `tests/perf/`, 시드
- 완료 조건: 북마크 1,000개 시드로 목록·검색의 p95를 측정하고 1초 이하인지 검사. 넘으면 인덱스 추가 여부를 사람에게 보고

### T-028 M2 마무리
- 상태: todo
- 실행: 수동
- 의존: T-024, T-025, T-026, T-027
- ID: -
- 보안 리뷰: -
- 범위: -
- 완료 조건: `scripts/verify.sh --full` 통과, M2 추적성 검사 통과, 사람이 직접 화면 확인

---

## M3. 사용자 승인

### T-030 상태 전이 규칙
- 상태: todo
- 실행: 자동
- 의존: T-028
- ID: FR-8, FR-9
- 보안 리뷰: -
- 범위: `src/lib/`, `tests/unit/`
- 완료 조건: ADR-0006 §5 전이표를 함수로 구현. unit 테스트로 허용 전이 전부와 대표적인 금지 전이(→ `pending` 등) 검증

### T-031 관리자 페이지
- 상태: todo
- 실행: 자동
- 의존: T-030
- ID: FR-8, NFR-8, S-3
- 보안 리뷰: 필요
- 범위: `src/app/admin/`, `tests/e2e/`
- 완료 조건:
  - 페이지 안에서 관리자 재확인 후 service role로 목록 조회. 관리자 본인 제외
  - UI_DESIGN §4.5 탭과 빈 상태
  - e2e: alice가 `/admin`에 접근하면 `/`로 이동

### T-032 승인·거절·회수 액션
- 상태: todo
- 실행: 자동
- 의존: T-031
- ID: FR-8, FR-9, NFR-8, S-3, S-4
- 보안 리뷰: 필요
- 범위: `src/app/admin/`, `tests/e2e/`
- 완료 조건:
  - 관리자 확인 → 전이 검사 → 변경. 이미 처리된 경우 안내
  - e2e: 승인, 거절, 회수 후 접근 거부, 재승인 후 데이터 유지, alice가 관리자 액션을 직접 호출하면 거부

### T-033 M3 마무리와 배포
- 상태: todo
- 실행: 수동
- 의존: T-032
- ID: -
- 보안 리뷰: -
- 범위: -
- 완료 조건:
  - `scripts/verify.sh --full` 통과, 전체 추적성 검사 통과
  - Vercel 배포, SECURITY §5 배포 체크리스트 전부 확인
