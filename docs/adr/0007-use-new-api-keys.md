# ADR-0007: Supabase의 새 API 키(publishable / secret)를 사용한다

- 상태: 승인 (Accepted)
- 날짜: 2026-12-07
- 관련 요구사항: NFR-3
- 근거: T-003 스파이크

## 상황 (Context)

Supabase는 두 가지 키 형식을 제공한다.

- 기존: `anon` 키, `service_role` 키 (JWT 서명 비밀로 서명한 JWT)
- 새 형식: `publishable` 키(`sb_publishable_...`), `secret` 키(`sb_secret_...`)

이전 문서(ADR-0002, 0003, 0006)는 기존 이름으로 작성되었다.
T-003 스파이크에서 새 키로 사용자 생성(관리 API), 비밀번호 로그인, `getUser()`, `@supabase/ssr` 서버 클라이언트가 모두 동작하는 것을 로컬에서 확인했다.

## 선택지 (Options)

| 선택지 | 장점 | 단점 |
|---|---|---|
| A. 기존 키 | 예제와 자료가 많음 | 키를 바꾸려면 JWT 서명 비밀을 바꿔야 해서, 다른 키와 모든 사용자 세션이 함께 무효화됨 |
| B. 새 키 | 키마다 따로 폐기·재발급할 수 있어서 유출 시 피해 범위가 작음 | 기존 이름으로 쓰인 자료와 용어가 섞임 |

## 결정 (Decision)

**B. 새 키**를 사용한다.

| 기존 이름 (이전 문서) | 새 이름 | 환경 변수 |
|---|---|---|
| anon 키 | publishable 키 | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| service role 키 | secret 키 | `SUPABASE_SECRET_KEY` |

- 권한은 같다. publishable 키는 `anon` 역할로, secret 키는 `service_role` 역할(RLS 우회)로 동작한다.
- 이전 ADR에서 "anon 키", "service role 키"라고 쓴 곳은 각각 publishable 키, secret 키로 읽는다. 이전 ADR의 본문은 고치지 않는다.

## 결과 (Consequences)

- 좋은 점: secret 키가 유출되면 그 키만 폐기하고 새로 발급하면 된다. 사용자 세션은 유지된다.
- 감수할 점: 인터넷의 예제 코드 대부분이 기존 이름을 쓴다. 에이전트가 예제를 따라 기존 이름의 환경 변수를 만들지 않도록 CLAUDE.md에 명시한다.
