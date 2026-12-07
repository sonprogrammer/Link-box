# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## 프로젝트

개인 북마크 웹앱. Next.js 16 (App Router, TypeScript, Tailwind) + Supabase (구글 로그인, Postgres, RLS), Vercel 배포.
관리자 1명(`ADMIN_EMAIL`)이 다른 사용자를 승인하고, 승인된 사용자는 자기 북마크만 접근한다.

현재 앱 코드(`src/app/`)는 `create-next-app` 템플릿 상태다. 구조와 결정은 `docs/`에 있다.

## 명령어

```bash
npm run dev                 # 개발 서버 (http://localhost:3000)
npm run lint
npm run typecheck           # next typegen && tsc --noEmit
npm run test:unit           # Vitest: tests/unit/**/*.test.ts
npm run test:e2e            # Playwright (Chromium), dev 서버를 자동 실행

npx vitest run tests/unit/<파일>        # unit 테스트 하나
npx vitest run -t "<이름 일부>"          # 이름으로 골라 실행
npx playwright test tests/e2e/<파일>    # e2e 하나

npx supabase start          # 로컬 Supabase (Docker 필요)
npx supabase db reset       # 마이그레이션 + seed 다시 적용
npx supabase stop
```

- Supabase CLI는 devDependency(v3)로 고정되어 있다. 전역 `supabase` 대신 `npx supabase`를 쓴다.
- `npx supabase status -o json`의 stdout은 stderr를 `/dev/null`로 버리거나 파이프로 넘기면 빌 때가 있다. stdout과 stderr를 모두 파일로 받는다.

## 구조 (big picture)

- 브라우저는 Supabase에 직접 접근하지 않는다. 모든 Supabase 접근은 서버(Proxy, 서버 컴포넌트, Server Actions, `/auth/callback`)에서 한다.
- `src/proxy.ts` (Next.js 16에서 `middleware`가 `proxy`로 이름이 바뀜): 세션 갱신, `profiles.status`에 따라 `/login`, `/pending`, `/denied`, `/`로 분기.
- 접근 제어는 두 겹이다: 앱(Proxy와 각 Server Action의 확인) + DB(RLS와 `CHECK` 제약). 앱을 거치지 않는 REST 요청도 DB가 막아야 한다.
- `src/lib/supabase/admin.ts`(secret 키, RLS 우회)는 `src/app/auth/callback/`과 `src/app/admin/`에서만 쓴다.
- 테이블은 `profiles`(status: pending/approved/rejected/revoked)와 `bookmarks`(tags는 `text[]`) 두 개.

## 문서

| 문서 | 내용 |
|---|---|
| `docs/PRD.md` | 요구사항 ID (FR-*, NFR-*), 마일스톤 |
| `docs/ARCH.md` | 컴포넌트, 디렉터리, 흐름 |
| `docs/adr/` | 결정 기록 |
| `docs/DATA_MODEL.md` | 테이블, 제약, RLS, 함수 SQL |
| `docs/SECURITY.md` | 보안 규칙 ID (S-*) |
| `docs/UI_DESIGN.md` | 화면과 화면별 상태 |
| `docs/TEST_PLAN.md` | 테스트 수준, 이름 규칙, 테스트 로그인 방법 |
| `docs/TASKS.md` | 작업 목록 (T-*) |
| `docs/PROGRESS.md` | **진행 상황과 다음 할 일. 세션을 시작하면 먼저 읽는다** |
