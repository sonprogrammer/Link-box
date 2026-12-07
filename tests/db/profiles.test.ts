// profiles 테이블과 가입 트리거 (DATA_MODEL §2, §6). 앱을 거치지 않고 Supabase API를 직접 부른다.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, test } from "vitest";
import { signedInClient } from "../helpers/db";
import { env, SEED_USERS } from "../helpers/seed";

const PERMISSION_DENIED = "42501";

function anonClient() {
  return createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

test("[FR-7] 새 사용자가 가입하면 profiles에 pending 행이 생긴다", async () => {
  const client = anonClient();
  const email = `t010-${crypto.randomUUID()}@example.com`;
  const { data: signUp, error: signUpError } = await client.auth.signUp({ email, password: "local-test-password" });
  expect(signUpError).toBeNull();

  const { data, error } = await client.from("profiles").select("id, email, status");
  expect(error).toBeNull();
  expect(data).toEqual([{ id: signUp.user!.id, email, status: "pending" }]);
});

test("[S-7] 로그인한 사용자는 자기 profiles 행만 읽는다", async () => {
  const alice = await signedInClient("alice");
  const { data, error } = await alice.from("profiles").select("id");
  expect(error).toBeNull();
  expect(data).toEqual([{ id: SEED_USERS.alice.id }]);
});

test("[NFR-4][S-7] 로그인하지 않은 요청은 profiles를 읽을 수 없다", async () => {
  const { error } = await anonClient().from("profiles").select("id");
  expect(error?.code).toBe(PERMISSION_DENIED);
});

describe("[NFR-8] 사용자는 profiles를 고칠 수 없다", () => {
  test("[NFR-8] 자기 status를 approved로 바꿀 수 없다", async () => {
    const alice = await signedInClient("alice");
    const { error } = await alice.from("profiles").update({ status: "approved" }).eq("id", SEED_USERS.alice.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  test("[NFR-8] profiles 행을 추가할 수 없다", async () => {
    const alice = await signedInClient("alice");
    const { error } = await alice
      .from("profiles")
      .insert({ id: crypto.randomUUID(), email: "x@example.com", status: "approved" });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  test("[NFR-8] 자기 profiles 행을 삭제할 수 없다", async () => {
    const alice = await signedInClient("alice");
    const { error } = await alice.from("profiles").delete().eq("id", SEED_USERS.alice.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  // 실행 권한 회수(S-9) 자체는 API로 확인할 수 없다. 트리거 함수는 API에 노출되지 않아 회수 전에도 같은 결과다.
  // 회수는 마이그레이션 리뷰에서 카탈로그(has_function_privilege)로 확인한다.
  test("[NFR-8][S-9] 가입 트리거 함수 handle_new_user는 API로 호출할 수 없다 (노출되지 않음)", async () => {
    const alice = await signedInClient("alice");
    const { error } = await alice.rpc("handle_new_user");
    expect(error?.code).toBe("PGRST202");
  });
});
