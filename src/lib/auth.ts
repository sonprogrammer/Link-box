import type { SupabaseClient, User } from "@supabase/supabase-js";

export type ProfileStatus = "pending" | "approved" | "rejected" | "revoked";

const PROFILE_STATUSES: readonly string[] = ["pending", "approved", "rejected", "revoked"];

// status가 null이면 로그인하지 않은 상태.
// "denied"는 profiles 행이 없거나 상태를 읽지 못한 경우 (S-5, fail-closed).
export type CurrentUser =
  | { user: null; status: null }
  | { user: User; status: ProfileStatus | "denied" };

// 인가 판단에는 getUser()만 쓴다. getSession()의 값은 검증되지 않은 쿠키 값이다 (S-1).
export async function getCurrentUser(supabase: SupabaseClient): Promise<CurrentUser> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return { user: null, status: null };

  try {
    const { data, error: profileError } = await supabase
      .from("profiles")
      .select("status")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError || !data || !PROFILE_STATUSES.includes(data.status)) {
      return { user, status: "denied" };
    }
    return { user, status: data.status as ProfileStatus };
  } catch {
    return { user, status: "denied" };
  }
}

const normalizeEmail = (email: string) => email.trim().toLowerCase();

// 관리자 판별은 이 함수 하나로만 한다 (S-2, ADR-0006 §2).
// 제공자는 app_metadata에서 읽는다. user_metadata는 사용자가 고칠 수 있다.
export function isAdmin(user: User | null): boolean {
  const adminEmail = normalizeEmail(process.env.ADMIN_EMAIL ?? "");
  if (!user || !adminEmail || !user.email) return false;
  return (
    normalizeEmail(user.email) === adminEmail &&
    user.app_metadata?.provider === "google" &&
    Boolean(user.email_confirmed_at)
  );
}
