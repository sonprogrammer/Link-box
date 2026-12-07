-- DATA_MODEL §2, §5 순서 1: user_status 타입, profiles 테이블, RLS, 권한 회수

create type public.user_status as enum ('pending', 'approved', 'rejected', 'revoked');

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  status     public.user_status not null default 'pending',
  created_at timestamptz not null default now()
);

-- RLS (S-7, ADR-0006 §4): 본인 행 읽기만 허용. 쓰기 정책은 두지 않는다.
alter table public.profiles enable row level security;

create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()));

-- 정책이 없으면 RLS가 막지만, 테이블 권한에서도 한 번 더 막는다.
-- Supabase가 새 테이블에 기본으로 주는 권한(TRUNCATE 등 RLS를 무시하는 것 포함)을 모두 회수하고, 읽기만 다시 준다.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
