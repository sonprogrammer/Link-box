# SECURITY: Bookmarks 보안 설계

- 상태: 확정 (Approved)
- 작성일: 2026-12-07
- 근거: [PRD §4](PRD.md), [ARCH §6](ARCH.md), [DATA_MODEL](DATA_MODEL.md), [ADR-0002](adr/0002-use-vercel-and-supabase.md), [ADR-0006](adr/0006-access-control-hardening.md)

이 문서는 **무엇을, 누구로부터, 어떻게 지키는지** 정리한다.
§3의 보안 규칙(S-번호)은 코드 리뷰와 보안 리뷰 에이전트의 판단 기준이 된다.

## 1. 지켜야 할 것 (자산)

| 자산 | 피해 시나리오 |
|---|---|
| 사용자의 북마크 | 다른 사람이 읽거나 지움 |
| 관리자 권한 | 공격자가 스스로를 승인하거나, 다른 사용자를 회수함 |
| 사용자 목록 (이메일) | 관리자가 아닌 사람에게 노출됨 |
| secret 키 (구 service role 키) | 유출되면 RLS를 우회해 DB 전체를 읽고 쓸 수 있음 |
| 사용자 세션 | 탈취되면 그 사용자로 행동할 수 있음 |

## 2. 공격자 (위협 모델)

| 공격자 | 할 수 있는 것 | 가정 |
|---|---|---|
| A1. 인터넷의 익명 사용자 | 앱 URL과 **Supabase publishable 키를 알고 있음** (공개 값). Supabase REST API를 직접 호출 | 항상 존재한다고 가정 |
| A2. 구글 계정이 있는 미승인 사용자 | 로그인은 성공함. 유효한 세션 쿠키를 가짐 | 누구나 될 수 있음 |
| A3. 승인된 일반 사용자 | 자기 북마크를 정상적으로 씀. 요청을 조작해 남의 데이터나 관리자 기능을 노림 | 악의가 있을 수 있음 |
| A4. 개발 중인 AI 에이전트 | 저장소 파일을 읽고 쓰고 명령을 실행함. 실수로 비밀 값을 노출하거나 보안 검사를 빼먹을 수 있음 | 악의는 없지만 실수할 수 있음 |

**범위 밖**: 관리자 본인의 악의, Vercel·Supabase·구글 자체의 침해, 사용자 기기의 악성 코드

## 3. 보안 규칙

각 규칙에 어떤 위협을 막는지, 어떻게 검증하는지 표시한다.

### 인증과 인가

| ID | 규칙 | 막는 위협 | 검증 |
|---|---|---|---|
| S-1 | 서버의 인가 판단은 `supabase.auth.getUser()`로 얻은 사용자만 쓴다. `getSession()` 값으로 판단하지 않는다. | A2, A3: 위조 쿠키 | 코드 리뷰, lint 규칙 |
| S-2 | 관리자 판별은 `src/lib/auth.ts`의 함수 하나로만 한다. 조건: 정규화한 이메일이 `ADMIN_EMAIL`과 같음 + 구글 로그인 + 이메일 확인됨. 로그인 제공자는 반드시 `app_metadata`에서 읽는다(`user_metadata`는 사용자가 고칠 수 있음) | A2, A3: 관리자 사칭 | 단위 테스트 |
| S-3 | 관리자 페이지와 관리자 Server Action은 미들웨어와 상관없이 **자기 안에서** S-2로 다시 확인한다. | A3: `/admin` 직접 접근 | E2E 테스트 |
| S-4 | 모든 Server Action은 처음에 S-1로 사용자를 확인하고, 승인 상태가 아니면 거부한다. Server Action은 페이지와 별개로 직접 호출될 수 있다. | A2: 액션 직접 호출 | E2E 테스트 |
| S-5 | `profiles` 행이 없거나 상태를 읽지 못하면 접근을 거부한다. (fail-closed) | 예외 상황의 권한 누수 | 단위 테스트 |
| S-6 | 로그인 콜백의 리다이렉트 대상(`next` 등)은 `/`로 시작하는 **내부 경로**만 허용한다. `//`로 시작하거나 다른 도메인이면 `/`로 보낸다. | A1: 오픈 리다이렉트(피싱) | 단위 테스트 |

### 데이터 접근

| ID | 규칙 | 막는 위협 | 검증 |
|---|---|---|---|
| S-7 | 모든 `public` 테이블은 RLS를 켠다. 새 테이블을 추가할 때도 같다. | A1, A3: API 직접 호출 | DB 테스트, 마이그레이션 리뷰 |
| S-8 | service role 클라이언트(`src/lib/supabase/admin.ts`)는 `src/app/auth/callback/`과 `src/app/admin/`에서만 import한다. | A4: 실수로 RLS 우회 | lint 규칙 또는 hook |
| S-9 | `security definer` 함수는 `search_path = ''`로 고정하고, API로 호출할 필요가 없으면 실행 권한을 회수한다. | A1: 권한 상승 | 마이그레이션 리뷰 |
| S-10 | 사용자 입력을 Supabase 필터 문자열(`.or()`, `.filter()` 등)에 직접 넣지 않는다. 필요하면 RPC 인자로 넘긴다. | A3: 필터 조작 | 코드 리뷰 |

### 입력과 출력

| ID | 규칙 | 막는 위협 | 검증 |
|---|---|---|---|
| S-11 | 입력 검증은 앱(`validation.ts`)과 DB(`CHECK`) 두 곳에 둔다. 같은 테스트 케이스로 둘 다 검증한다. | A1, A3: 검증 우회 | 단위 테스트 + DB 테스트 |
| S-12 | `dangerouslySetInnerHTML`을 쓰지 않는다. | A3: 저장형 XSS | lint 규칙 |
| S-13 | 북마크 링크를 `href`에 출력하기 전에 스킴이 `http`/`https`인지 다시 확인한다. 외부 링크는 `rel="noopener noreferrer"`를 붙인다. | A3: `javascript:` 링크 | 단위 테스트 |

### 비밀 값

| ID | 규칙 | 막는 위협 | 검증 |
|---|---|---|---|
| S-14 | 비밀 값은 환경 변수로만 주입한다. 로컬은 `.env.local`(git 제외), 배포는 Vercel 환경 변수. 저장소에는 값이 빈 `.env.example`만 둔다. | 유출 | `tests/unit/secrets.test.ts` (MVP에서 gitleaks 대신) |
| S-15 | 비밀 값(`SUPABASE_SECRET_KEY`, `ADMIN_EMAIL`)에는 `NEXT_PUBLIC_` 접두사를 붙이지 않는다. 붙이면 브라우저 번들에 들어간다. | 유출 | lint 규칙 또는 hook |
| S-16 | 비밀 값과 세션 토큰을 로그나 에러 메시지에 출력하지 않는다. | 유출 | 코드 리뷰 |

### 개발 환경 (AI 에이전트, A4)

| ID | 규칙 | 검증 |
|---|---|---|
| S-17 | 에이전트는 `.env*` 파일(`.env.example` 제외)을 읽거나 출력하지 않는다. | hook으로 차단 |
| S-18 | 에이전트는 원격 Supabase 프로젝트에 직접 마이그레이션을 적용하거나 데이터를 바꾸지 않는다. 로컬 Supabase에서만 작업한다. | 권한 설정으로 차단 |
| S-19 | 에이전트는 RLS 정책, `security definer` 함수, 인증 코드를 바꾸면 보안 리뷰를 거친다. | 자동화 스크립트에서 강제 |

> S-17~S-19는 하네스(`.claude/settings.json`, hooks, `execute.py`)를 만들 때 그대로 옮긴다.

## 4. 프레임워크가 기본으로 막아 주는 것

다음은 직접 구현하지 않고 프레임워크에 맡긴다. **버전이 바뀌면 동작이 달라질 수 있으므로**, 프로젝트를 만들 때 설치된 버전의 문서로 확인한다.

| 위협 | 담당 | 비고 |
|---|---|---|
| XSS (일반 출력) | React의 기본 이스케이프 | S-12를 지킬 때만 유효 |
| CSRF (Server Action) | Next.js가 요청의 Origin과 Host를 비교 | Next.js 16.5 문서로 확인 (T-003) |
| HTTPS | Vercel | 기본 제공 |
| 로그인 무차별 대입 | 구글 | 비밀번호 로그인이 없음 |

## 5. 배포 체크리스트

배포 전에 사람이 직접 확인한다.

- [ ] Supabase Auth: **Email 제공자 끔**, Google만 켬
- [ ] Supabase Auth: 이메일 확인(Confirm email)과 이메일 변경 확인(Secure email change)이 켜져 있음. 꺼져 있으면 구글 사용자가 API로 자기 이메일을 `ADMIN_EMAIL`로 바꿔 S-2를 통과할 수 있다 (T-011 리뷰)
- [ ] Supabase Auth: 리다이렉트 허용 URL에 배포 도메인만 등록
- [ ] Vercel 환경 변수: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `ADMIN_EMAIL` 설정
- [ ] `SUPABASE_SECRET_KEY`와 `ADMIN_EMAIL`에 `NEXT_PUBLIC_` 접두사가 없음
- [ ] 브라우저 개발자 도구에서 세션 쿠키가 `HttpOnly`, `Secure`, `SameSite`인지 확인 (NFR-5)
- [ ] Supabase 대시보드의 Security Advisor에 경고가 없음 (RLS 누락 등)
- [ ] 원격 DB에 `db push --include-seed`나 `db reset --linked`를 쓰지 않음. 시드(`supabase/seed.sql`)의 테스트 사용자는 비밀번호가 저장소에 공개되어 있다
- [ ] 운영 `auth.users`에 `@example.com` 사용자가 없음
- [ ] 운영 `ADMIN_EMAIL`이 로컬 테스트 값(`admin@example.com`)이 아님
- [ ] 관리자 계정으로 로그인해 자동 승인되는지 확인
- [ ] 다른 구글 계정으로 로그인해 승인 대기 화면이 나오는지 확인

## 6. 사고 대응

| 상황 | 조치 |
|---|---|
| secret 키 유출 의심 | Supabase에서 그 키만 폐기·재발급 (ADR-0007) → Vercel 환경 변수 교체 → 재배포 |
| 승인하지 않은 사용자의 접근 확인 | 관리자 페이지에서 회수 → 원인이 된 경로를 테스트로 재현하고 수정 |
| 저장소에 비밀 값 커밋 | 키를 즉시 재발급 (git 이력에서 지우는 것만으로는 부족함) |
