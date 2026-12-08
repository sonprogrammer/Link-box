# DATA_MODEL: Bookmarks 데이터 모델

- 상태: 확정 (Approved)
- 작성일: 2026-12-07
- 근거: [PRD §3.1](PRD.md), [ARCH §4](ARCH.md), [ADR-0005](adr/0005-tags-as-text-array.md), [ADR-0006](adr/0006-access-control-hardening.md)

이 문서의 SQL은 **설계 의도를 보여 주는 초안**이다. 실제 마이그레이션 파일(`supabase/migrations/`)은 구현 단계에서 이 문서를 기준으로 작성하고, 아래 §6의 테스트로 검증한다.

## 1. 전체 구조

```
auth.users (Supabase Auth가 관리)
    │ 1:1  (가입 시 트리거로 생성)
    ▼
public.profiles ── id, email, status
    │ 1:N
    ▼
public.bookmarks ── id, user_id, url, title, tags[], created_at
```

- 사용자가 삭제되면 `profiles`, `bookmarks`도 함께 삭제된다. (`on delete cascade`)
- 회수(`revoked`)나 거절(`rejected`)은 삭제가 아니다. 데이터는 그대로 남는다. (FR-9)

## 2. profiles

```sql
create type public.user_status as enum ('pending', 'approved', 'rejected', 'revoked');

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  status     public.user_status not null default 'pending',
  created_at timestamptz not null default now()
);
```

**RLS** (ADR-0006 §4): 본인 행 읽기만 허용. 쓰기 정책은 **두지 않는다**.

```sql
alter table public.profiles enable row level security;

create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()));

-- 정책이 없으면 RLS가 막지만, 테이블 권한에서도 한 번 더 막는다.
-- Supabase가 새 테이블에 기본으로 주는 권한(TRUNCATE 등 RLS를 무시하는 것 포함)을 모두 회수하고, 읽기만 다시 준다. (T-010 리뷰)
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
```

- `status` 변경은 service role(RLS 우회)을 쓰는 서버 코드에서만 한다. 허용되는 전이는 [ADR-0006 §5](adr/0006-access-control-hardening.md)의 표를 따르고, 서버 코드가 검사한다.

**가입 트리거** (FR-7): 새 사용자가 생기면 `pending` 행을 만든다.

```sql
create function public.handle_new_user()
returns trigger
language plpgsql
security definer          -- auth.users 트리거에서 public.profiles에 쓰기 위해 필요
set search_path = ''      -- 검색 경로 조작 공격 방지. 모든 이름은 스키마까지 적는다.
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, lower(btrim(new.email)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 이 함수를 API로 직접 호출하지 못하게 한다.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
```

## 3. bookmarks

```sql
create table public.bookmarks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid()
             references public.profiles (id) on delete cascade,
  url        text not null,
  title      text not null,
  tags       text[] not null default '{}',
  created_at timestamptz not null default now(),

  -- NFR-1: http/https만 허용 (앱을 거치지 않은 요청도 DB가 거부)
  constraint bookmarks_url_scheme  check (url ~* '^https?://'),
  constraint bookmarks_url_length  check (char_length(url) between 1 and 2048),
  -- 원래 길이 200자 이하, 공백 문자(\s: 스페이스, 탭, 줄바꿈 등)가 아닌 글자가 하나 이상
  constraint bookmarks_title_length check (char_length(title) <= 200 and title ~ '\S'),
  -- PRD §3.1: 태그 최대 10개, 각 1~30자, 정규화됨, 중복 없음
  constraint bookmarks_tags_valid  check (public.tags_are_valid(tags))
);
```

**태그 검증 함수**: `CHECK` 안에서는 하위 쿼리를 쓸 수 없으므로 함수로 만든다.

```sql
create function public.tags_are_valid(tags text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select
    cardinality(tags) <= 10
    and array_position(tags, null) is null                       -- null 원소 없음
    and not exists (
      select 1 from unnest(tags) as t
      where char_length(t) not between 1 and 30
         or t <> lower(t) or t ~ '^\s|\s$'                     -- 정규화된 값만 (소문자, 앞뒤 공백 문자 없음)
    )
    and cardinality(tags) = (select count(distinct t) from unnest(tags) as t)  -- 중복 없음
$$;
```

- 공백 판정은 앱(`trim()`)과 DB(정규식 `\s`)가 같게 본다. 스페이스뿐 아니라 탭, 줄바꿈도 공백이다.
- 제목은 앱이 앞뒤 공백을 지운 값을 저장한다. DB는 원래 길이(200자 이하)와 공백만이 아닌지를 확인한다.
- 정규화(공백 제거, 소문자 변환)는 **앱이 저장 전에 한다**. DB는 정규화되지 않은 값이 들어오면 거부만 한다. 그래야 앱 경로를 거치지 않은 요청도 규칙을 지키게 된다.

**승인 여부 함수**: RLS 정책에서 쓴다.

```sql
create function public.is_approved()
returns boolean
language sql
stable
security invoker          -- 호출한 사용자 권한으로 실행. profiles는 본인 행만 읽힘
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and status = 'approved'
  )
$$;
```

**함수 실행 권한**: 기본으로 `public`, `anon`에게도 주어지는 EXECUTE를 회수한다. `authenticated`는 남긴다. CHECK(`tags_are_valid`)와 RLS(`is_approved`)를 평가할 때 insert하는 사용자에게 필요하다.

```sql
revoke all on function public.tags_are_valid(text[]) from public, anon;
revoke all on function public.is_approved() from public, anon;
```

**RLS** (NFR-4, NFR-7): 본인 소유이면서 본인이 승인된 상태일 때만 읽기, 추가, 삭제. 수정 기능은 범위 밖이므로 update 정책은 두지 않는다.

```sql
alter table public.bookmarks enable row level security;

create policy "bookmarks_select_own_approved"
  on public.bookmarks for select to authenticated
  using (user_id = (select auth.uid()) and public.is_approved());

create policy "bookmarks_insert_own_approved"
  on public.bookmarks for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_approved());

create policy "bookmarks_delete_own_approved"
  on public.bookmarks for delete to authenticated
  using (user_id = (select auth.uid()) and public.is_approved());

-- Supabase가 새 테이블에 기본으로 주는 권한(TRUNCATE 등 RLS를 무시하는 것 포함)을 모두 회수하고 필요한 것만 다시 준다.
-- anon은 아무 권한도 없다. insert는 url, title, tags 컬럼만 허용한다.
-- id, user_id(auth.uid()), created_at은 기본값으로만 채워지고, 지정하면 42501로 거부된다.
revoke all on public.bookmarks from anon, authenticated;
grant select, delete on public.bookmarks to authenticated;
grant insert (url, title, tags) on public.bookmarks to authenticated;
```

**인덱스**

```sql
-- FR-4: 내 북마크 최신순 목록
create index bookmarks_user_created_idx on public.bookmarks (user_id, created_at desc);
```

- 검색용 인덱스(태그 GIN, 제목 trigram)는 처음에는 만들지 않는다. NFR-6을 측정해서 기준을 넘으면 추가한다.

## 4. 검색 (FR-5, PRD §3.1)

검색은 **DB 함수(RPC) 하나**로 처리한다.

```sql
create function public.search_bookmarks(q text)
returns setof public.bookmarks
language sql
stable
security invoker          -- RLS가 그대로 적용됨
set search_path = ''
as $$
  select * from public.bookmarks
  where
    title ilike '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'
    or tags @> array[lower(btrim(q))]
  order by created_at desc
$$;

revoke all on function public.search_bookmarks(text) from public, anon;
```

- 제목은 대소문자 구분 없는 부분 일치. 검색어의 `%`, `_`, `\`는 일반 문자로 처리한다.
- 태그는 정규화한 검색어와 정확히 일치.
- 사용자 필터(`user_id = 나`)를 함수에 직접 쓰지 않아도 RLS가 본인 것만 돌려준다. `security invoker`가 그래서 중요하다.

**RPC로 하는 이유**: Supabase 클라이언트의 `.or()` 필터는 조건을 **문자열로** 조립한다. 사용자 입력을 그 문자열에 그대로 넣으면 쉼표나 괄호로 필터 조건을 조작할 수 있다. 함수 인자로 넘기면 입력이 항상 값으로만 취급된다.

## 5. 마이그레이션 순서

| 순서 | 내용 | 마일스톤 |
|---|---|---|
| 1 | `user_status` 타입, `profiles` 테이블, RLS, 권한 회수 | M1 |
| 2 | `handle_new_user` 함수와 트리거 | M1 |
| 3 | `tags_are_valid`, `is_approved` 함수 | M2 |
| 4 | `bookmarks` 테이블, 제약, RLS, 권한 회수, 인덱스 | M2 |
| 5 | `search_bookmarks` 함수 | M2 |
| 6 | 역할별 권한 명시: `service_role`은 `profiles` select·update만, `authenticated`는 세 함수 execute | 배포 (T-033) |

**로컬과 클라우드의 기본 권한이 다르다.** 로컬은 새 테이블·함수에 `anon`, `authenticated`, `service_role` 권한을 자동으로 주지만, 클라우드 프로젝트는 주지 않는다(`service_role`도 `profiles`를 읽지 못했고, `public`에서 회수한 함수를 `authenticated`가 실행하지 못했다). 그래서 앱이 쓰는 권한은 마이그레이션에 **명시적으로** `grant`하고, 로컬에서 자동으로 받은 권한은 `revoke`해서 로컬 테스트가 운영과 같은 조건에서 돌게 한다. 새 테이블이나 함수를 추가할 때도 같다.

## 6. 검증 항목 (DB 테스트)

모두 **앱을 거치지 않고 DB에 직접 요청**하는 테스트다. 테스트 이름에 요구사항 ID를 붙인다. 상세 테스트 계획은 `TEST_PLAN.md`에서 다룬다.

| ID | 검증 내용 |
|---|---|
| FR-7 | 새 사용자를 만들면 `profiles`에 `pending` 행이 생긴다 |
| NFR-4 | `pending`, `rejected`, `revoked` 사용자는 자기 북마크도 읽기·추가·삭제할 수 없다 |
| NFR-4 | 로그인하지 않은 요청(anon)은 두 테이블 모두 읽을 수 없다 |
| NFR-7 | 승인된 사용자 A는 B의 북마크를 읽기·삭제할 수 없고, `user_id`를 B로 지정해 추가할 수도 없다 |
| NFR-7 | `search_bookmarks`는 본인 북마크만 돌려준다 |
| NFR-8 | 사용자는 자기 `profiles.status`를 바꿀 수 없고, `profiles` 행을 추가·삭제할 수 없다 |
| NFR-8 | 사용자는 `handle_new_user`를 직접 호출할 수 없다 |
| S-8 | secret 키(`service_role`)는 `profiles`를 읽고 상태를 바꿀 수 있지만 행을 추가·삭제할 수 없다 |
| NFR-4 | 로그인한 사용자는 `is_approved`, `tags_are_valid`, `search_bookmarks`를 실행할 수 있다 (배포에서 권한이 빠진 사고의 회귀 테스트) |
| NFR-1 | `javascript:`, `data:`, 스킴 없는 URL은 `insert`가 거부된다 |
| FR-3 | 태그 11개, 31자 태그, 대문자·앞뒤 공백 태그, 중복 태그는 거부된다 |
| FR-5 | 검색어 `%`는 모든 제목이 아니라 `%`가 들어간 제목만 찾는다 |
| FR-9 | `revoked`에서 `approved`로 돌아오면 기존 북마크가 그대로 보인다 |

**테스트용 시드 사용자** (M2부터 사용)

| 사용자 | 상태 | 용도 |
|---|---|---|
| admin | `approved` | 관리자 |
| alice | `approved` | 일반 승인 사용자 |
| bob | `approved` | alice와의 격리 테스트 상대 |
| carol | `pending` | 미승인 차단 테스트 |
| dave | `revoked` | 회수 차단과 재승인 테스트 |
