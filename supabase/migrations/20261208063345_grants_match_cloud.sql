-- 클라우드 프로젝트는 새 테이블·함수에 역할별 권한을 자동으로 주지 않는다. 로컬은 준다.
-- 그래서 로컬 테스트는 통과했는데 배포에서 42501이 났다 (2026-12-08, T-033).
-- 앱이 쓰는 권한을 명시하고, 로컬에서 자동으로 받은 권한은 회수해서 로컬도 운영과 같은 조건에서 테스트한다.
-- grant/revoke는 다시 실행해도 결과가 같다. 운영에는 SQL Editor에서 손으로 먼저 준 상태다.

-- 관리자 기능(로그인 콜백의 자동 승인, /admin 목록과 상태 변경)이 secret 키로 쓰는 것만 준다 (S-8).
revoke all on public.profiles from service_role;
grant select, update on public.profiles to service_role;

-- CHECK(tags_are_valid)와 RLS(is_approved), 검색 RPC는 로그인한 사용자 권한으로 실행된다.
-- 20261207145544, 20261207145550에서 public 실행 권한을 회수했으므로 authenticated에 직접 준다.
revoke all on function public.tags_are_valid(text[]) from authenticated;
revoke all on function public.is_approved() from authenticated;
revoke all on function public.search_bookmarks(text) from authenticated;
grant execute on function public.tags_are_valid(text[]) to authenticated;
grant execute on function public.is_approved() to authenticated;
grant execute on function public.search_bookmarks(text) to authenticated;

-- bookmarks와 위 함수들의 service_role 권한은 건드리지 않는다. 앱은 쓰지 않고, 로컬 테스트가 준비·확인용으로 쓴다
-- (secret 키로 북마크를 넣으면 CHECK가 tags_are_valid를 service_role 권한으로 실행한다).
-- 운영 DB에서는 service_role이 bookmarks를 읽지 못해도 앱 동작에 영향이 없다.
