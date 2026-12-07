-- DATA_MODEL §2, §5 순서 2: 가입 트리거 (FR-7). 새 사용자가 생기면 pending 행을 만든다.

create function public.handle_new_user()
returns trigger
language plpgsql
security definer          -- auth.users 트리거에서 public.profiles에 쓰기 위해 필요
set search_path = ''      -- 검색 경로 조작 공격 방지 (S-9). 모든 이름은 스키마까지 적는다.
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

-- 이 함수를 API로 직접 호출하지 못하게 한다 (S-9).
revoke execute on function public.handle_new_user() from public, anon, authenticated;
