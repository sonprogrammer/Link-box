// 관리자 Server Action (ARCH: 관리자 확인 → 전이 검사 → 변경). Server Action은 직접 호출될 수 있으므로
// proxy와 상관없이 액션 안에서 관리자인지 다시 확인해야 한다 (S-3, S-4). 사용자와 Supabase 클라이언트를 바꿔 끼워 액션만 직접 부른다.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { User } from "@supabase/supabase-js";

const ADMIN_ID = "00000000-0000-0000-0000-00000000000a";
const TARGET_ID = "00000000-0000-0000-0000-0000000000c0";

// 사용자 세션 클라이언트: getUser() (S-1)와, getCurrentUser가 읽는 자기 profiles 행 select().eq().maybeSingle()
const getUser = vi.fn<() => Promise<{ data: { user: User | null }; error: null }>>();
const ownProfile = vi.fn<() => Promise<{ data: { status: string } | null; error: null }>>();
const sessionFrom = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: ownProfile }) }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser }, from: sessionFrom }) }));

// secret 키 클라이언트: 대상 조회 select().eq().maybeSingle(), 변경 update().eq()...select()
const maybeSingle = vi.fn<() => Promise<{ data: { email: string; status: string } | null; error: null }>>();
const selectEq = vi.fn(() => ({ maybeSingle }));
const select = vi.fn(() => ({ eq: selectEq }));
const updateEqs: unknown[][] = [];
const updateSelect = vi.fn<() => Promise<{ data: { id: string }[]; error: null }>>();
const update = vi.fn(() => {
  const chain = {
    eq: (...args: unknown[]) => {
      updateEqs.push(args);
      return chain;
    },
    select: updateSelect,
  };
  return chain;
});
const from = vi.fn(() => ({ select, update }));
const createAdminClient = vi.fn(() => ({ from }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => createAdminClient() }));

// refresh()는 요청 밖에서 부르면 실패하므로 아무 일도 하지 않게 바꾼다
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { changeStatus } = await import("@/app/admin/actions");

function user(overrides: Partial<User> = {}): User {
  return {
    id: ADMIN_ID,
    aud: "authenticated",
    created_at: "2026-12-07T00:00:00Z",
    email: "admin@example.com",
    email_confirmed_at: "2026-12-07T00:00:00Z",
    app_metadata: { provider: "google", providers: ["google"] },
    user_metadata: {},
    ...overrides,
  };
}

const signedInAs = (u: User | null) => getUser.mockResolvedValue({ data: { user: u }, error: null });

function form(to: string, id = TARGET_ID) {
  const f = new FormData();
  f.set("id", id);
  f.set("to", to);
  return f;
}

const DENIED = "권한이 없습니다.";
const ALREADY = "이미 처리된 사용자입니다. 목록을 새로 고쳤습니다.";

beforeEach(() => {
  vi.clearAllMocks();
  updateEqs.length = 0;
  vi.stubEnv("ADMIN_EMAIL", "admin@example.com");
  ownProfile.mockResolvedValue({ data: { status: "approved" }, error: null });
});
afterEach(() => vi.unstubAllEnvs());

describe("관리자 확인", () => {
  const NOT_ADMIN: [string, User | null][] = [
    ["로그인하지 않음", null],
    ["alice(approved, 관리자 아님)", user({ id: "00000000-0000-0000-0000-0000000000a1", email: "alice@example.com" })],
    ["관리자 이메일이지만 구글 로그인이 아님", user({ app_metadata: { provider: "email" } })],
    ["관리자 이메일이지만 이메일 미확인", user({ email_confirmed_at: undefined })],
  ];

  test.each(NOT_ADMIN)("[S-3][NFR-8] %s 이면 secret 키 클라이언트를 쓰지 않고 거부한다", async (_name, u) => {
    signedInAs(u);
    const result = await changeStatus({}, form("approved"));
    expect(createAdminClient).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(result).toEqual({ error: DENIED });
  });

  test.each(["pending", "rejected", "revoked"])(
    "[S-4] 관리자지만 본인 상태가 %s(approved 아님)이면 secret 키 클라이언트를 쓰지 않고 거부한다",
    async (status) => {
      signedInAs(user());
      ownProfile.mockResolvedValue({ data: { status }, error: null });
      const result = await changeStatus({}, form("approved"));
      expect(sessionFrom).toHaveBeenCalledWith("profiles");
      expect(createAdminClient).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(result).toEqual({ error: DENIED });
    },
  );

  test("[NFR-8] 관리자 본인은 대상이 될 수 없다", async () => {
    signedInAs(user());
    const result = await changeStatus({}, form("revoked", ADMIN_ID));
    expect(update).not.toHaveBeenCalled();
    expect(result).toEqual({ error: DENIED });
  });

  test("[S-3] 대상 id나 상태 값이 올바르지 않으면 변경하지 않는다", async () => {
    signedInAs(user());
    expect(await changeStatus({}, form("approved", "not-a-uuid"))).toEqual({ error: DENIED });
    expect(await changeStatus({}, form("deleted"))).toEqual({ error: DENIED });
    expect(update).not.toHaveBeenCalled();
  });
});

describe("전이 검사와 변경", () => {
  beforeEach(() => signedInAs(user()));

  const ALLOWED: [string, string, string][] = [
    ["pending", "approved", "carol@example.com을 승인했습니다."],
    ["pending", "rejected", "carol@example.com을 거절했습니다."],
    ["approved", "revoked", "carol@example.com의 접근을 회수했습니다."],
    ["rejected", "approved", "carol@example.com을 승인했습니다."],
    ["revoked", "approved", "carol@example.com을 승인했습니다."],
  ];

  test.each(ALLOWED)("[FR-8][FR-9] %s → %s: 현재 상태가 그대로일 때만 바꾼다", async (from_, to, message) => {
    maybeSingle.mockResolvedValue({ data: { email: "carol@example.com", status: from_ }, error: null });
    updateSelect.mockResolvedValue({ data: [{ id: TARGET_ID }], error: null });
    const result = await changeStatus({}, form(to));
    expect(selectEq).toHaveBeenCalledWith("id", TARGET_ID);
    expect(update).toHaveBeenCalledExactlyOnceWith({ status: to });
    expect(updateEqs).toEqual([
      ["id", TARGET_ID],
      ["status", from_],
    ]);
    expect(result).toEqual({ message });
  });

  test("[FR-8][FR-9] 표에 없는 전이(→ pending, approved → rejected)는 변경하지 않고 이미 처리됨을 알린다", async () => {
    maybeSingle.mockResolvedValue({ data: { email: "carol@example.com", status: "approved" }, error: null });
    expect(await changeStatus({}, form("pending"))).toEqual({ error: ALREADY });
    expect(await changeStatus({}, form("rejected"))).toEqual({ error: ALREADY });
    expect(update).not.toHaveBeenCalled();
  });

  test("[FR-8] 대상 사용자가 없으면 이미 처리됨을 알린다", async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await changeStatus({}, form("approved"))).toEqual({ error: ALREADY });
    expect(update).not.toHaveBeenCalled();
  });

  test("[FR-8] 조회와 변경 사이에 다른 창에서 처리되어 바뀐 행이 없으면 이미 처리됨을 알린다", async () => {
    maybeSingle.mockResolvedValue({ data: { email: "carol@example.com", status: "pending" }, error: null });
    updateSelect.mockResolvedValue({ data: [], error: null });
    expect(await changeStatus({}, form("approved"))).toEqual({ error: ALREADY });
  });
});
