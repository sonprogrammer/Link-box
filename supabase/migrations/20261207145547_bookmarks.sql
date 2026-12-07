-- DATA_MODEL §3, §5 순서 4: bookmarks 테이블, 제약, RLS, 권한 회수, 인덱스

create table public.bookmarks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid()
             references public.profiles (id) on delete cascade,
  url        text not null,
  title      text not null,
  tags       text[] not null default '{}',
  created_at timestamptz not null default now(),

  -- NFR-1: http/https만 허용 (앱을 거치지 않은 요청도 DB가 거부)
  constraint bookmarks_url_scheme   check (url ~* '^https?://'),
  constraint bookmarks_url_length   check (char_length(url) between 1 and 2048),
  -- 원래 길이 200자 이하, 공백 문자(\s: 스페이스, 탭, 줄바꿈 등)가 아닌 글자가 하나 이상
  constraint bookmarks_title_length check (char_length(title) <= 200 and title ~ '\S'),
  -- PRD §3.1: 태그 최대 10개, 각 1~30자, 정규화됨, 중복 없음
  constraint bookmarks_tags_valid   check (public.tags_are_valid(tags))
);

-- RLS (S-7, NFR-4, NFR-7): 본인 소유이면서 본인이 승인된 상태일 때만 읽기, 추가, 삭제. update 정책은 두지 않는다.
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

-- Supabase가 새 테이블에 기본으로 주는 권한(TRUNCATE 등 RLS를 무시하는 것 포함)을 모두 회수하고,
-- 필요한 것만 다시 준다 (T-010 리뷰). anon은 아무 권한도 없다.
-- insert는 url, title, tags 컬럼만 허용한다 (T-020 리뷰). id, user_id(auth.uid()), created_at은 기본값으로만 채워진다.
revoke all on public.bookmarks from anon, authenticated;
grant select, delete on public.bookmarks to authenticated;
grant insert (url, title, tags) on public.bookmarks to authenticated;

-- FR-4: 내 북마크 최신순 목록
create index bookmarks_user_created_idx on public.bookmarks (user_id, created_at desc);
