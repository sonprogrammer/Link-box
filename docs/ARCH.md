# ARCH: Bookmarks 시스템 구조

- 상태: 확정 (Approved)
- 작성일: 2026-12-07
- 근거: [PRD](PRD.md), [ADR-0001](adr/0001-use-nextjs.md), [ADR-0002](adr/0002-use-vercel-and-supabase.md), [ADR-0003](adr/0003-access-control.md), [ADR-0005](adr/0005-tags-as-text-array.md), [ADR-0006](adr/0006-access-control-hardening.md), [ADR-0007](adr/0007-use-new-api-keys.md)

## 1. 개요

```
 브라우저  (Supabase에 직접 접근하지 않음, ADR-0006 §7)
    │  HTTPS (NFR-5)
    ▼
┌──────────────────────── Vercel ─────────────────────────┐
│  Next.js (App Router), 모든 Supabase 접근은 서버에서만   │
│                                                          │
│  ① 미들웨어: 세션 갱신, getUser()로 확인 → 화면 분기     │
│  ② 페이지: 북마크 / 승인 대기 / 접근 거부 / 관리자       │
│  ③ Server Actions: 북마크 추가·삭제, 승인·거절·회수      │
│  ④ 로그인 콜백: 세션 생성, 관리자면 approved로 맞춤      │
└───────────────┬──────────────────────┬───────────────────┘
                │ publishable 키+세션  │ secret 키
                │                      │ (④, 관리자 페이지와 액션만)
                ▼                      ▼
┌──────────────────────── Supabase ───────────────────────┐
│  Auth: Google만 허용 (Email 제공자 끔)                   │
│  Postgres: profiles, bookmarks                           │
│  RLS: 본인 소유 AND 승인된 사용자만 접근 (NFR-4, NFR-7)  │
│  CHECK 제약: URL 스킴, 길이, 태그 개수 (NFR-1)           │
└──────────────────────────────────────────────────────────┘
```

## 2. 컴포넌트와 책임

| 컴포넌트 | 책임 | 관련 요구사항 |
|---|---|---|
| 미들웨어 | 요청마다 세션을 갱신하고 쿠키를 다시 씀. `getUser()`와 `profiles.status`로 로그인 / 승인 대기 / 접근 거부 / 정상 화면 분기. `profiles` 행이 없으면 접근 거부 | FR-1, FR-7, NFR-4 |
| 로그인 콜백 | 구글 로그인 결과로 세션 쿠키 설정. 관리자 조건(ADR-0006 §2)을 만족하면 **매 로그인 시** service role로 `approved`로 맞춤 | FR-1, NFR-5, NFR-8 |
| 북마크 페이지 | 목록(최신순), 추가 폼, 검색, 삭제. 링크 출력 시 스킴 재확인 | FR-2~6, NFR-2 |
| 북마크 Server Actions | `validation.ts`로 입력 검증 후 사용자 세션으로 DB에 쓰기 | FR-2, FR-3, FR-6, NFR-1 |
| 관리자 페이지 | **자기 안에서 관리자 여부를 다시 확인**한 뒤 service role로 전체 사용자 목록 조회. 상태별 목록과 승인 / 거절 / 회수 버튼 | FR-8, FR-9, NFR-8 |
| 관리자 Server Actions | 관리자 여부 확인 → 허용된 상태 전이인지 확인 → service role로 `profiles.status` 변경. 관리자 계정은 대상에서 제외 | FR-8, FR-9, NFR-8 |
| 승인 대기 / 접근 거부 페이지 | 상태 안내와 로그아웃 버튼만 표시 | FR-7 |
| Supabase RLS | 앱을 거치지 않은 요청까지 포함해 데이터 접근을 DB에서 차단 | NFR-4, NFR-7 |
| DB `CHECK` 제약 | 앱을 거치지 않은 요청의 잘못된 입력을 DB에서 거부 | NFR-1 |
| DB 트리거 | 새 사용자 가입 시 `profiles`에 `pending` 행 생성 (`security definer`, `search_path` 고정) | FR-7 |

## 3. 디렉터리 구조 (예정)

```
src/
├── proxy.ts                    ① 세션 갱신과 접근 분기 (Next.js 16의 Proxy, 구 middleware)
├── app/
│   ├── login/                  로그인 화면 (공개)
│   ├── auth/callback/          ④ 로그인 콜백 (공개)
│   ├── (app)/                  승인된 사용자 전용 영역
│   │   ├── page.tsx            북마크 목록, 검색, 추가
│   │   └── actions.ts          북마크 Server Actions
│   ├── pending/                승인 대기 화면
│   ├── denied/                 접근 거부 화면 (rejected, revoked)
│   └── admin/                  관리자 페이지와 관리자 Server Actions
└── lib/
    ├── supabase/
    │   ├── server.ts           서버용 클라이언트 (publishable 키 + 사용자 세션, 쿠키 httpOnly)
    │   └── admin.ts            service role 클라이언트 ※ 사용 허용: auth/callback, admin/ 만
    ├── auth.ts                 getUser() 래퍼, 관리자 판별 (이메일 정규화, 구글, 이메일 확인)
    └── validation.ts           URL, 제목, 태그 입력 검증과 태그 정규화
supabase/
└── migrations/                 테이블, CHECK 제약, RLS 정책, 트리거 SQL
tests/
├── unit/                       입력 검증, 관리자 판별, 상태 전이
├── db/                         RLS와 CHECK 제약 테스트 (DB에 직접 요청)
└── e2e/                        브라우저 흐름 테스트
```

- 브라우저용 Supabase 클라이언트(`client.ts`)는 만들지 않는다. (ADR-0006 §7)
- Next.js 16부터 `middleware`는 `proxy`로 이름이 바뀌었다(T-003 확인). 문서에서 "미들웨어"는 이 `proxy.ts`를 가리킨다.
- 세션 쿠키는 서버 클라이언트의 `cookieOptions`로 `httpOnly: true`를 설정한다(T-003 확인, NFR-5).

## 4. 데이터 모델 요약

상세 정의(정확한 타입, 제약, 인덱스, RLS 정책 SQL)는 `DATA_MODEL.md`에서 다룬다.

| 테이블 | 컬럼 | 설명 |
|---|---|---|
| `profiles` | `id` (= auth 사용자 id), `email`, `status`, `created_at` | `status`: `pending` / `approved` / `rejected` / `revoked`. RLS는 본인 행 SELECT만 허용 (쓰기 정책 없음) |
| `bookmarks` | `id`, `user_id`, `url`, `title`, `tags` (`text[]`), `created_at` | RLS: 본인 소유 AND 본인이 `approved`. `CHECK`: URL 스킴과 길이, 제목 길이, 태그 개수와 길이 |

- 태그를 `text[]`로 두는 이유: [ADR-0005](adr/0005-tags-as-text-array.md)
- 상태 전이 규칙: [ADR-0006 §5](adr/0006-access-control-hardening.md)
- 검색 규칙: [PRD §3.1](PRD.md). 북마크 1,000개 규모에서는 인덱스 없이도 NFR-6을 만족할 것으로 보고, 측정 후 필요하면 GIN 인덱스를 추가한다.

## 5. 주요 흐름

**로그인**
1. 사용자가 구글 로그인 → Supabase Auth가 사용자 생성 (처음일 때)
2. 처음이면 DB 트리거가 `profiles`에 `pending` 행 생성
3. 로그인 콜백: `getUser()`로 확인한 사용자가 관리자 조건을 만족하면 service role로 `approved`로 맞춤 (매 로그인)
4. 미들웨어가 `status`에 따라 분기: `approved` → 북마크, `pending` → 승인 대기, `rejected`·`revoked`·행 없음 → 접근 거부

**북마크 추가**
1. 폼 제출 → Server Action
2. `getUser()`로 사용자 확인
3. `validation.ts`: `http`/`https` 스킴만 허용(NFR-1), 길이 제한, 태그 정규화와 개수 제한(PRD §3.1)
4. 사용자 세션으로 `bookmarks`에 `insert` 한 번 → RLS가 "본인 소유 AND 승인됨"을, `CHECK` 제약이 입력 규칙을 다시 확인
5. 화면은 React 기본 이스케이프로 출력. `dangerouslySetInnerHTML`은 사용하지 않음(NFR-2)

**관리자 승인 / 거절 / 회수**
1. 관리자 페이지에서 버튼 클릭 → 관리자 Server Action
2. `getUser()`로 확인한 사용자가 관리자 조건을 만족하는지 확인. 아니면 거부
3. 대상이 관리자 본인이 아닌지, 요청한 상태 전이가 허용된 것인지 확인 (ADR-0006 §5)
4. `lib/supabase/admin.ts`(service role)로 대상의 `status` 변경
5. 대상 사용자는 다음 요청부터 바뀐 상태로 분기됨

## 6. 보안 경계

| 비밀 값 / 키 | 사용 위치 | 클라이언트 노출 |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | 서버 | 허용 (공개 값) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 서버 | 허용 (공개 키. 공격자도 알 수 있다고 가정하고, RLS와 `CHECK`로 보호) |
| `SUPABASE_SECRET_KEY` | `src/lib/supabase/admin.ts`에서만. 이 모듈은 `auth/callback`과 `admin/`에서만 가져다 씀 | **금지** (RLS 우회) |
| `ADMIN_EMAIL` | `src/lib/auth.ts` | 금지 |
| 구글 OAuth 클라이언트 시크릿 | Supabase 대시보드 설정에만 | 금지 (앱 코드에 없음) |

**배포 체크리스트** (상세는 `SECURITY.md`)
- Supabase Auth에서 Email 제공자를 끄고 Google만 허용
- Vercel 환경 변수에 `ADMIN_EMAIL`, `SUPABASE_SECRET_KEY` 설정
- 세션 쿠키가 `HttpOnly`, `Secure`, `SameSite`로 설정되는지 확인 (NFR-5)

## 7. API 명세를 따로 두지 않는 이유

외부에 공개하는 HTTP API가 없다. 화면은 Next.js Server Actions로만 서버와 통신한다.
따라서 `API_SPEC.md`는 만들지 않는다. 외부 API가 필요해지면 그때 새 ADR과 함께 추가한다.

단, Supabase는 publishable 키로 접근할 수 있는 REST API를 자동으로 공개한다. 이 API는 앱이 쓰지 않더라도 **공격 경로로 간주**하고, RLS와 `CHECK` 제약으로 막는다.

## 8. 마일스톤별 구현 범위

| 마일스톤 | 만드는 컴포넌트 |
|---|---|
| M1. 로그인과 접근 제어 | Supabase 설정(Google만 허용), `profiles` 테이블과 트리거와 RLS, `lib/supabase/*`, `lib/auth.ts`, 로그인 화면, 로그인 콜백, 미들웨어, 승인 대기 / 접근 거부 화면 |
| M2. 북마크 | `bookmarks` 테이블과 RLS와 `CHECK` 제약, `validation.ts`, 북마크 페이지와 Server Actions, 테스트용 사용자 시드 |
| M3. 사용자 승인 | 관리자 페이지와 관리자 Server Actions, 상태 전이 검증 |
