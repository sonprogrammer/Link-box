-- DATA_MODEL §3, §5 순서 3: tags_are_valid, is_approved 함수

-- 태그 검증 (FR-3, PRD §3.1). CHECK 안에서는 하위 쿼리를 쓸 수 없으므로 함수로 만든다.
-- 정규화는 앱이 저장 전에 한다 (src/lib/validation.ts). DB는 정규화되지 않은 값을 거부만 한다 (S-11).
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

-- 승인 여부 (NFR-4). RLS 정책에서 쓴다.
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

-- 함수 실행 권한 (T-020 리뷰): 기본으로 public, anon에게도 주어지는 EXECUTE를 회수한다.
-- authenticated는 남긴다. CHECK(tags_are_valid)와 RLS(is_approved)를 평가할 때 insert하는 사용자에게 필요하다.
revoke all on function public.tags_are_valid(text[]) from public, anon;
revoke all on function public.is_approved() from public, anon;
