import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getCurrentUser, isAdmin } from "@/lib/auth";

// 관리자 조건을 모두 만족하는 사용자. 각 테스트에서 조건 하나만 바꾼다.
function adminUser(overrides: Partial<User> = {}): User {
  return {
    id: "00000000-0000-0000-0000-000000000001",
    aud: "authenticated",
    created_at: "2026-12-07T00:00:00Z",
    email: "admin@example.com",
    email_confirmed_at: "2026-12-07T00:00:00Z",
    app_metadata: { provider: "google", providers: ["google"] },
    user_metadata: {},
    ...overrides,
  };
}

describe("isAdmin", () => {
  beforeEach(() => vi.stubEnv("ADMIN_EMAIL", "admin@example.com"));
  afterEach(() => vi.unstubAllEnvs());

  test("[S-2] 모든 조건을 만족하면 true", () => {
    expect(isAdmin(adminUser())).toBe(true);
  });

  test("[S-2] 이메일의 대소문자와 앞뒤 공백은 정규화해서 비교한다", () => {
    vi.stubEnv("ADMIN_EMAIL", "  Admin@Example.COM ");
    expect(isAdmin(adminUser({ email: " ADMIN@example.com  " }))).toBe(true);
  });

  test("[S-2] 이메일이 ADMIN_EMAIL과 다르면 false", () => {
    expect(isAdmin(adminUser({ email: "alice@example.com" }))).toBe(false);
  });

  test("[S-2] 이메일이 없으면 false", () => {
    expect(isAdmin(adminUser({ email: undefined }))).toBe(false);
  });

  test("[S-2] ADMIN_EMAIL이 비어 있으면 false", () => {
    vi.stubEnv("ADMIN_EMAIL", "");
    // 공백 이메일은 정규화하면 ""가 되어 빈 ADMIN_EMAIL과 같아진다. !adminEmail 검사만 이 경우를 막는다.
    expect(isAdmin(adminUser({ email: " " }))).toBe(false);
  });

  test("[S-2] 로그인 제공자가 구글이 아니면 false", () => {
    expect(isAdmin(adminUser({ app_metadata: { provider: "email", providers: ["email"] } }))).toBe(false);
  });

  test("[S-2] user_metadata의 provider는 무시한다 (app_metadata만 본다)", () => {
    const user = adminUser({
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: { provider: "google" },
    });
    expect(isAdmin(user)).toBe(false);
  });

  test("[S-2] 이메일이 확인되지 않았으면 false", () => {
    expect(isAdmin(adminUser({ email_confirmed_at: undefined }))).toBe(false);
  });

  test("[S-2] 사용자가 없으면 false", () => {
    expect(isAdmin(null)).toBe(false);
  });
});

// getUser()와 profiles 조회 결과만 흉내 내는 가짜 클라이언트.
// getSession()은 호출되면 실패하게 해서 S-1을 함께 확인한다.
function fakeClient(opts: {
  user: User | null;
  userError?: unknown;
  profile?: { status: string } | null;
  profileError?: unknown;
}) {
  const client = {
    auth: {
      getUser: async () => ({ data: { user: opts.user }, error: opts.userError ?? null }),
      getSession: async () => {
        throw new Error("getSession()은 인가 판단에 쓰지 않는다 (S-1)");
      },
    },
    from: (table: string) => {
      expect(table).toBe("profiles");
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () =>
          opts.profileError
            ? { data: null, error: opts.profileError }
            : { data: opts.profile ?? null, error: null },
      };
      return query;
    },
  };
  return client as unknown as SupabaseClient;
}

describe("getCurrentUser", () => {
  const user = adminUser({ email: "alice@example.com" });

  test("[S-1] getUser()로 사용자를 얻고 profiles의 상태를 돌려준다", async () => {
    const result = await getCurrentUser(fakeClient({ user, profile: { status: "approved" } }));
    expect(result).toEqual({ user, status: "approved" });
  });

  test("[S-1] getUser()가 사용자를 돌려주지 않으면 로그인하지 않은 상태다", async () => {
    const result = await getCurrentUser(fakeClient({ user: null, userError: new Error("invalid JWT") }));
    expect(result).toEqual({ user: null, status: null });
  });

  test("[S-5] profiles 행이 없으면 접근 거부", async () => {
    const result = await getCurrentUser(fakeClient({ user, profile: null }));
    expect(result).toEqual({ user, status: "denied" });
  });

  test("[S-5] profiles 조회가 오류면 접근 거부", async () => {
    const result = await getCurrentUser(fakeClient({ user, profileError: new Error("db down") }));
    expect(result).toEqual({ user, status: "denied" });
  });

  test("[S-5] 알 수 없는 status 값이면 접근 거부", async () => {
    const result = await getCurrentUser(fakeClient({ user, profile: { status: "superuser" } }));
    expect(result).toEqual({ user, status: "denied" });
  });
});
