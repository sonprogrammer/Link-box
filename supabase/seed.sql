-- 로컬 테스트용 시드 사용자 (DATA_MODEL §6, TEST_PLAN §4, §5)
-- `npx supabase db reset` 때 적용된다. 로컬 전용이다. 원격에는 넣지 않는다 (S-18).
--
-- - 로그인 제공자는 app_metadata에서 google로 둔다. 관리자 판별(S-2)이 이 값을 본다.
--   실제 로그인은 로컬에서만 켠 이메일·비밀번호로 한다 (ADR-0006 §2).
--   그래서 auth.identities.provider와 세션의 amr은 email이다. 실제 구글 사용자와 다르므로
--   S-2의 "구글 로그인"은 app_metadata.provider로만 판별한다.
-- - 비밀번호는 모두 tests/helpers/seed.ts의 SEED_PASSWORD 와 같다.
-- - admin의 이메일은 .env.local의 ADMIN_EMAIL(admin@example.com)과 같아야 한다.
-- - 상태(DATA_MODEL §6)는 파일 끝에서 채운다. profiles 행은 가입 트리거가 pending으로 만든다.
--
-- auth.users에 직접 넣는 것은 공식 관리 API가 아니라 Supabase Auth 내부 테이블에 의존한다.
-- CLI 버전을 올린 뒤 로그인이 안 되면 이 파일부터 의심한다.

with seed(id, email) as (
  values
    ('00000000-0000-0000-0000-00000000000a'::uuid, 'admin@example.com'),
    ('00000000-0000-0000-0000-0000000000a1'::uuid, 'alice@example.com'),
    ('00000000-0000-0000-0000-0000000000b0'::uuid, 'bob@example.com'),
    ('00000000-0000-0000-0000-0000000000c0'::uuid, 'carol@example.com'),
    ('00000000-0000-0000-0000-0000000000d0'::uuid, 'dave@example.com')
),
users as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    -- Auth 서버는 아래 토큰 칸이 NULL이면 로그인에 실패한다. 빈 문자열로 둔다.
    confirmation_token, recovery_token, email_change_token_new, email_change
  )
  select
    '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
    extensions.crypt('local-test-password', extensions.gen_salt('bf')), now(),
    '{"provider": "google", "providers": ["google"]}', '{}', now(), now(),
    '', '', '', ''
  from seed
  returning id, email
)
insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), 'email', now(), now(), now()
from users;

-- 상태 (DATA_MODEL §6): admin, alice, bob은 approved, carol은 pending, dave는 revoked
update public.profiles set status = 'approved'
where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b0');
update public.profiles set status = 'revoked'
where id = '00000000-0000-0000-0000-0000000000d0';
