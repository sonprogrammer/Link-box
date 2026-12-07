# ARCH: Bookmarks 시스템 구조

- 상태: 확정 (Approved)
- 작성일: 2026-12-07
- 근거: [PRD](PRD.md), [ADR-0001](adr/0001-use-nextjs.md), [ADR-0002](adr/0002-use-vercel-and-supabase.md), [ADR-0003](adr/0003-access-control.md), [ADR-0004](adr/0004-tags-as-separate-tables.md)

## 1. 개요

```
 브라우저
    │  HTTPS (NFR-5)
    ▼
┌──────────────────────── Vercel ─────────────────────────┐
│  Next.js (App Router)                                    │
│                                                          │
│  ① 미들웨어: 로그인/승인 상태 확인 → 화면 분기 (FR-7)    │
│  ② 페이지: 북마크 / 승인 대기 / 접근 거부 / 관리자       │
│  ③ Server Actions: 북마크 추가·삭제, 승인·거절·회수      │
│  ④ 로그인 콜백: 세션 생성, 관리자 자동 승인              │
└───────────────┬──────────────────────┬───────────────────┘
                │ anon 키 + 사용자 세션 │ service role 키 (관리자 기능만)
                ▼                      ▼
┌──────────────────────── Supabase ───────────────────────┐
│  Auth: 구글 로그인 (FR-1)                                │
│  Postgres: profiles, bookmarks, tags, bookmark_tags      │
│  RLS: 본인 소유 AND 승인된 사용자만 접근 (NFR-4, NFR-7)  │
└──────────────────────────────────────────────────────────┘
```

## 2. 컴포넌트와 책임

| 컴포넌트 | 책임 | 관련 요구사항 |
|---|---|---|
| 미들웨어 | 요청마다 세션과 `status`를 확인해 로그인 / 승인 대기 / 접근 거부 / 정상 화면으로 분기 | FR-1, FR-7, NFR-4 |
| 로그인 콜백 | Supabase Auth의 구글 로그인 결과를 받아 세션 쿠키 설정. 이메일이 `ADMIN_EMAIL`이면 `approved`로 변경 | FR-1, NFR-5, NFR-8 |
| 북마크 페이지 | 목록(최신순), 추가 폼, 검색, 삭제 | FR-2~6, NFR-2 |
| 북마크 Server Actions | 입력 검증(URL 스킴, 길이) 후 사용자 세션으로 DB에 쓰기 | FR-2, FR-3, FR-6, NFR-1 |
| 관리자 페이지 | 대기, 승인, 거절 목록. 승인 / 거절 / 회수 버튼 | FR-8, FR-9 |
| 관리자 Server Actions | 관리자인지 확인 → service role 클라이언트로 `profiles.status` 변경 | FR-8, FR-9, NFR-8 |
| 승인 대기 / 접근 거부 페이지 | 상태 안내와 로그아웃 버튼만 표시 | FR-7 |
| Supabase RLS | 앱을 거치지 않은 요청까지 포함해 데이터 접근을 DB에서 차단 | NFR-4, NFR-7 |
| DB 트리거 | 새 사용자 가입 시 `profiles`에 `pending` 행 생성 | FR-7 |

## 3. 디렉터리 구조 (예정)

```
src/
├── middleware.ts               ① 접근 분기 (아래 참고)
├── app/
│   ├── login/                  로그인 화면
│   ├── auth/callback/          ④ 로그인 콜백
│   ├── (app)/                  승인된 사용자 전용 영역
│   │   ├── page.tsx            북마크 목록, 검색, 추가
│   │   └── actions.ts          북마크 Server Actions
│   ├── pending/                승인 대기 화면
│   ├── denied/                 접근 거부 화면
│   └── admin/                  관리자 페이지와 관리자 Server Actions
└── lib/
    ├── supabase/
    │   ├── server.ts           서버용 클라이언트 (anon 키 + 사용자 세션)
    │   ├── client.ts           브라우저용 클라이언트 (anon 키)
    │   └── admin.ts            service role 클라이언트 ※ 서버 전용, 관리자 Server Actions에서만 사용
    └── validation.ts           URL, 제목, 태그 입력 검증
supabase/
└── migrations/                 테이블, RLS 정책, 트리거 SQL
tests/
├── unit/                       입력 검증 등
├── db/                         RLS 정책 테스트 (DB에 직접 요청)
└── e2e/                        브라우저 흐름 테스트
```

> 참고: Next.js 최신 버전에서는 `middleware.ts`의 이름이 `proxy.ts`로 바뀌었을 수 있습니다. 프로젝트를 만들 때 설치된 버전의 문서를 확인하고 이름을 맞춥니다.

## 4. 데이터 모델 요약

상세 정의(제약조건, 인덱스, RLS 정책 SQL)는 `DATA_MODEL.md`에서 다룬다.

| 테이블 | 컬럼 | 설명 |
|---|---|---|
| `profiles` | `id` (= auth 사용자 id), `email`, `status`, `created_at` | `status`: `pending` / `approved` / `rejected` |
| `bookmarks` | `id`, `user_id`, `url`, `title`, `created_at` | |
| `tags` | `id`, `user_id`, `name`, `created_at` | `(user_id, name)` 유일. 사용자별 태그 |
| `bookmark_tags` | `bookmark_id`, `tag_id` | 북마크와 태그 연결. 북마크 삭제 시 함께 삭제 |

태그를 별도 테이블로 두는 이유는 [ADR-0004](adr/0004-tags-as-separate-tables.md) 참고.
- 검색(FR-5): 제목은 부분 일치, 태그는 `tags.name` 일치 후 `bookmark_tags`로 북마크를 찾는다. 북마크 1,000개 규모에서는 NFR-6(1초)을 충분히 만족한다.
- RLS는 네 테이블 모두에 건다. `bookmark_tags`는 "연결된 북마크와 태그가 둘 다 본인 소유"일 때만 허용한다.

## 5. 주요 흐름

**로그인과 첫 접속**
1. 사용자가 구글 로그인 → Supabase Auth가 사용자 생성
2. DB 트리거가 `profiles`에 `pending` 행 생성
3. 로그인 콜백: 이메일이 `ADMIN_EMAIL`이면 service role로 `approved`로 변경
4. 미들웨어가 `status`에 따라 화면으로 보냄: `approved` → 북마크, `pending` → 승인 대기, `rejected` → 접근 거부

**북마크 추가 (예시)**
1. 폼 제출 → Server Action
2. `validation.ts`: `http`/`https` 스킴만 허용(NFR-1), 길이 제한
3. 사용자 세션으로 한 트랜잭션 안에서 처리: 북마크 `insert` → 없는 태그는 `tags`에 생성 → `bookmark_tags` 연결. 각 단계에서 RLS가 "본인 소유 AND 승인됨"을 다시 확인
4. 화면은 React 기본 이스케이프로 출력. `dangerouslySetInnerHTML`은 사용하지 않음(NFR-2)

**관리자 승인**
1. 관리자 페이지에서 [승인] → 관리자 Server Action
2. 세션 이메일과 `ADMIN_EMAIL` 비교. 다르면 거부
3. `lib/supabase/admin.ts`(service role)로 대상의 `status`를 `approved`로 변경
4. 대상 사용자는 다음 요청부터 미들웨어를 통과

## 6. 보안 경계

| 비밀 값 / 키 | 사용 위치 | 클라이언트 노출 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | 서버, 브라우저 | 허용 (공개 값) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 서버, 브라우저 | 허용 (RLS로 보호되는 공개 키) |
| `SUPABASE_SERVICE_ROLE_KEY` | `src/lib/supabase/admin.ts`에서만 | **금지** (RLS 우회) |
| `ADMIN_EMAIL` | 로그인 콜백, 관리자 Server Actions | 금지 |
| 구글 OAuth 클라이언트 시크릿 | Supabase 대시보드 설정에만 | 금지 (앱 코드에 없음) |

규칙의 상세와 위협 모델은 `SECURITY.md`에서 다룬다.

## 7. API 명세를 따로 두지 않는 이유

외부에 공개하는 HTTP API가 없다. 화면은 Next.js Server Actions로만 서버와 통신한다.
따라서 `API_SPEC.md`는 만들지 않는다. 외부 API가 필요해지면 그때 새 ADR과 함께 추가한다.

## 8. 마일스톤별 구현 범위

| 마일스톤 | 만드는 컴포넌트 |
|---|---|
| M1. 로그인과 접근 제어 | Supabase 설정, `profiles` 테이블과 트리거와 RLS, 로그인 화면, 로그인 콜백, 미들웨어, 승인 대기 / 접근 거부 화면, `lib/supabase/*` |
| M2. 북마크 | `bookmarks`, `tags`, `bookmark_tags` 테이블과 RLS, `validation.ts`, 북마크 페이지와 Server Actions |
| M3. 사용자 승인 | 관리자 페이지와 관리자 Server Actions |
