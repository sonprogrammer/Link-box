// 앱이 실제로 쓰는 역할별 권한 (마이그레이션 20261208063345). 로컬은 권한을 자동으로 넉넉히 주므로,
// 마이그레이션이 회수한 뒤 필요한 것만 다시 줬는지를 여기서 확인한다. 빠지면 배포에서 42501이 난다.
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "vitest";
import { signedInClient } from "../helpers/db";
import { env, SEED_USERS } from "../helpers/seed";

const PERMISSION_DENIED = "42501";
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), noSession);

test("[S-8] secret 키는 profiles를 읽고 상태를 바꿀 수 있다 (관리자 자동 승인, 승인 화면)", async () => {
  const read = await service.from("profiles").select("status").eq("id", SEED_USERS.carol.id).single();
  expect(read.error).toBeNull();
  // 같은 값으로 바꿔서 다른 테스트의 시드 상태를 건드리지 않는다
  const write = await service.from("profiles").update({ status: read.data!.status }).eq("id", SEED_USERS.carol.id);
  expect(write.error).toBeNull();
});

test("[S-8] secret 키도 profiles 행을 추가하거나 지울 수 없다 (필요한 권한만)", async () => {
  const insert = await service.from("profiles").insert({ id: crypto.randomUUID(), email: "x@example.com" });
  expect(insert.error?.code).toBe(PERMISSION_DENIED);
  const del = await service.from("profiles").delete().eq("id", SEED_USERS.carol.id);
  expect(del.error?.code).toBe(PERMISSION_DENIED);
});

test("[NFR-4] 로그인한 사용자는 북마크 추가·검색에 쓰이는 DB 함수를 실행할 수 있다", async () => {
  const alice = await signedInClient("alice");
  expect((await alice.rpc("is_approved")).error).toBeNull();
  expect((await alice.rpc("tags_are_valid", { tags: ["react"] })).error).toBeNull();
  expect((await alice.rpc("search_bookmarks", { q: "" })).error).toBeNull();
});
