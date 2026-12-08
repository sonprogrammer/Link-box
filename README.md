# Link-box

개인 북마크 웹앱. 구글로 로그인하고, 관리자가 승인한 사용자만 자기 북마크를 저장·검색·삭제할 수 있다.

- 배포: https://link-box-one.vercel.app (승인된 사용자만 사용 가능)
- 목적: **Claude Code로 문서 → 하네스 → 자동화 순서의 개발 흐름을 연습**하는 프로젝트. 앱 자체보다 "어떻게 만들었는지"가 핵심이다.

## 기능

| 사용자 | 할 수 있는 것 |
|---|---|
| 처음 로그인한 사용자 | 승인 대기 화면만 본다 |
| 승인된 사용자 | 북마크 추가(URL, 제목, 태그), 최신순 목록, 제목·태그 검색, 삭제. 자기 북마크만 보인다 |
| 관리자 (`ADMIN_EMAIL`) | 첫 로그인 때 자동 승인. `/admin`에서 다른 사용자를 승인·거절·회수·재승인 |
| 거절·회수된 사용자 | 접근 거부 화면만 본다. 다시 승인되면 기존 북마크가 그대로 보인다 |

## 기술 스택

- **Next.js 16** (App Router, Server Actions, `proxy.ts`), TypeScript, Tailwind
- **Supabase**: 구글 로그인(Auth), Postgres, RLS. 새 API 키(`publishable`, `secret`)를 쓴다
- **Vercel** 배포
- 테스트: Vitest(unit, db), Playwright(e2e)

## 구조

```
브라우저 ──▶ Vercel (Next.js)
              ├─ proxy.ts            세션 갱신, 상태별 화면 분기 (/login, /pending, /denied, /)
              ├─ 서버 컴포넌트·Server Actions   사용자 권한(publishable 키 + 세션)으로 DB 접근
              ├─ /auth/callback      구글 로그인 완료, 관리자 자동 승인 (secret 키)
              └─ /admin              사용자 승인 관리 (secret 키)
                     │
                     ▼
              Supabase (Auth + Postgres)
              ├─ profiles   사용자 상태: pending / approved / rejected / revoked
              └─ bookmarks  url, title, tags(text[])
```

**접근 제어는 두 겹이다.** 앱을 거치지 않고 Supabase API를 직접 불러도 DB가 막는다.

1. **앱**: `proxy.ts`가 상태별로 화면을 나누고, 각 Server Action이 스스로 다시 확인한다. 인가 판단은 `getUser()` 결과만 쓰고, 관리자 판별은 이메일 + 구글 로그인 + 이메일 확인 여부로 한다(`user_metadata`는 쓰지 않음).
2. **DB**: 모든 테이블에 RLS. `bookmarks`는 "본인 것이고 승인된 사용자"일 때만 읽기·추가·삭제. 역할별 권한은 전부 회수한 뒤 필요한 것만 다시 준다(insert는 `url, title, tags` 컬럼만). 입력 검증은 앱과 DB `CHECK` 양쪽에 두고 같은 테스트 케이스로 확인한다.

브라우저는 Supabase에 직접 접근하지 않는다. 세션 쿠키는 `HttpOnly`, `SameSite=Lax`, 배포에서는 `Secure`.

## 만든 방식

### 1. 문서 먼저

코드 전에 요구사항과 설계를 문서로 정하고, 요구사항마다 ID를 붙였다.

| 문서 | 내용 |
|---|---|
| [PRD](docs/PRD.md) | 요구사항 ID(FR-\*, NFR-\*), 마일스톤 M0~M3 |
| [ARCH](docs/ARCH.md), [ADR](docs/adr/) | 구조와 결정 기록 (왜 Supabase, 왜 태그를 `text[]`로 등) |
| [DATA_MODEL](docs/DATA_MODEL.md) | 테이블, 제약, RLS, 함수 SQL |
| [SECURITY](docs/SECURITY.md) | 보안 규칙 ID(S-\*)와 배포 체크리스트 |
| [UI_DESIGN](docs/UI_DESIGN.md) | 화면과 화면별 상태 |
| [TEST_PLAN](docs/TEST_PLAN.md) | 테스트 수준, 이름 규칙, 테스트 로그인 방법 |
| [TASKS](docs/TASKS.md) | 작업 목록(T-\*). 범위, 의존, 완료 조건 |
| [PROGRESS](docs/PROGRESS.md) | 진행 상황과 다음 할 일. 새 세션은 여기부터 읽는다 |

### 2. 하네스: Claude Code가 지켜야 할 것을 강제

- **`CLAUDE.md`**: 작업 범위, 완료 기준, 테스트 이름 규칙, 보안 규칙(S-1, S-2, S-15 등)
- **`.claude/hooks/guard.mjs`** (PreToolUse hook): `.env*` 읽기, 원격 Supabase 변경(`link`, `db push` 등), 키 출력, `NEXT_PUBLIC_`이 붙은 비밀 값 이름을 차단
- **`.claude/settings.json`**: 허용 명령과 원격 변경 MCP 도구 차단
- **`scripts/verify.sh`**: 완료 판정. lint → typecheck → 추적성 → unit → db (`--full`이면 e2e까지)
- **`scripts/check-trace.mjs`**: 추적성 검사. 끝난 마일스톤의 요구사항 ID마다 그 ID로 시작하는 테스트(`[NFR-7] alice는 bob의 북마크를 읽을 수 없다`)가 있어야 통과

### 3. 자동화: `scripts/execute.py`

```
TASKS.md에서 다음 작업 선택 (todo, 자동, 의존 완료)
  → 새 claude -p 세션에 작업 정의를 넘겨 구현 (테스트 먼저)
  → 스크립트가 직접 verify.sh + 바뀐 e2e로 판정 (실패하면 최대 3번 재시도)
  → 범위 밖 파일이 바뀌었으면 멈춤
  → 보안 리뷰가 필요한 작업이면 읽기 전용 리뷰 세션이 보고서를 쓰고 멈춤
  → 사람이 리뷰를 보고 결정 → 새 세션이 반영 → 사람이 확인하고 커밋
```

- 구현 세션과 리뷰 세션을 나눈다. 리뷰는 "테스트 이름이 주장하는 것을 테스트가 실제로 증명하는가"까지 본다.
- 앞선 작업의 리뷰에서 넘긴 메모(PROGRESS.md)를 다음 작업 프롬프트에 붙인다.
- 사용 한도 등으로 세션이 실패하면 판정하지 않고 멈춘다.
- 리뷰가 실제로 잡은 것: 오픈 리다이렉트 우회, 토큰 갱신 응답의 캐시 헤더 누락, 이메일 변경으로 관리자 권한을 얻는 경로, 증명하지 못하는 테스트 이름 등.

### 4. 배포에서 배운 것

로컬 테스트는 모두 통과했는데 배포에서 실패한 것이 있었다.

- **로컬과 클라우드의 DB 기본 권한이 다르다.** 로컬 Supabase는 새 테이블·함수에 역할별 권한을 자동으로 주지만 클라우드는 주지 않는다. 그래서 앱이 쓰는 권한을 마이그레이션에 명시하고, 로컬에서도 자동 권한을 회수해 운영과 같은 조건으로 테스트한다(`tests/db/grants.test.ts`).
- 환경 변수 URL 형식, Supabase 리다이렉트 URL 설정 같은 설정 실수는 배포 체크리스트로 막는다.

## 로컬 실행

필요한 것: Node 22 이상, Docker Desktop

```bash
npm install
npx supabase start          # 로컬 Supabase (Docker). 출력에 키가 나오므로 파일로 받는 것을 권장
npx supabase db reset       # 마이그레이션 + 테스트 시드 적용
cp .env.example .env.local  # 값은 npx supabase status 결과로 채운다. ADMIN_EMAIL=admin@example.com
npm run dev                 # http://localhost:3000
```

로컬 시드(`supabase/seed.sql`)에는 테스트 사용자 5명(admin, alice, bob, carol, dave `@example.com`)이 비밀번호 로그인으로 들어 있다. **운영 DB에는 넣지 않는다.**

## 테스트

```bash
scripts/verify.sh           # lint + typecheck + 추적성 + unit + db
scripts/verify.sh --full    # 위 + e2e
```

| 수준 | 위치 | 내용 |
|---|---|---|
| unit | `tests/unit/` | 입력 검증, 상태 전이, 화면 분기, Server Action의 권한 확인, 저장소 비밀 값 스캔 |
| db | `tests/db/` | 앱을 거치지 않고 publishable 키로 직접 요청: RLS, 제약, 권한 |
| e2e | `tests/e2e/` | 화면 흐름, Server Action 직접 호출 거부, XSS |

## 배포

Vercel + 클라우드 Supabase. 절차와 확인 항목은 [SECURITY §5 배포 체크리스트](docs/SECURITY.md)를 따른다.

- Vercel 환경 변수: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `ADMIN_EMAIL` (비밀 값에 `NEXT_PUBLIC_`을 붙이지 않는다)
- 운영 DB의 스키마 변경은 마이그레이션 파일의 SQL을 SQL Editor에서 실행한다 ([PROGRESS](docs/PROGRESS.md) "운영 DB에 스키마를 바꿀 때")

## 다음 할 일

[TASKS.md M4](docs/TASKS.md)와 [GitHub 이슈](https://github.com/sonprogrammer/Link-box/issues)에 있다.
