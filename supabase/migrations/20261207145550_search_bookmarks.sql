-- DATA_MODEL §4, §5 순서 5: 검색 함수 (FR-5, PRD §3.1)
-- 사용자 입력을 필터 문자열에 넣지 않고 함수 인자로만 받는다 (S-10).

create function public.search_bookmarks(q text)
returns setof public.bookmarks
language sql
stable
security invoker          -- RLS가 그대로 적용되어 본인 북마크만 돌려준다 (NFR-7)
set search_path = ''
as $$
  select * from public.bookmarks
  where
    -- 제목: 대소문자 구분 없는 부분 일치. 검색어의 \, %, _ 는 일반 문자로 취급한다.
    title ilike '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%' escape '\'
    -- 태그: 정규화한 검색어와 정확히 일치
    or tags @> array[lower(btrim(q))]
  order by created_at desc
$$;

-- 실행 권한 (T-020 리뷰): public, anon에게서 회수한다. 승인된 사용자는 authenticated로 호출한다.
revoke all on function public.search_bookmarks(text) from public, anon;
