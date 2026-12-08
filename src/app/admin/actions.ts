"use server";

import { refresh } from "next/cache";
import { getCurrentUser, isAdmin, type ProfileStatus } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { canTransition } from "@/lib/transitions";

export type ChangeStatusState = { message?: string; error?: string };

const DENIED = "권한이 없습니다.";
const ALREADY = "이미 처리된 사용자입니다. 목록을 새로 고쳤습니다.";
const SERVER_ERROR = "문제가 생겼습니다. 잠시 후 다시 시도해 주세요.";

// 관리자 전이의 도착 상태만 있다. pending으로 가는 전이는 canTransition이 막는다.
const DONE: Record<Exclude<ProfileStatus, "pending">, (email: string) => string> = {
  approved: (email) => `${email}을 승인했습니다.`,
  rejected: (email) => `${email}을 거절했습니다.`,
  revoked: (email) => `${email}의 접근을 회수했습니다.`,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES: readonly string[] = ["pending", "approved", "rejected", "revoked"];
const isStatus = (value: string): value is ProfileStatus => STATUSES.includes(value);

// 승인·거절·회수·재승인 (FR-8, FR-9): 관리자 확인 → 전이 검사 → 변경 (ARCH, ADR-0006 §3, §5)
// Server Action은 직접 호출될 수 있으므로 proxy와 상관없이 여기서 관리자인지 다시 확인한다 (S-1, S-2, S-3).
export async function changeStatus(_prev: ChangeStatusState, formData: FormData): Promise<ChangeStatusState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAdmin(user)) return { error: DENIED };
  // 관리자 본인도 승인 상태여야 한다 (S-4). ADMIN_EMAIL을 나중에 설정하면 관리자 계정이 pending일 수 있다.
  const { status } = await getCurrentUser(supabase);
  if (status !== "approved") return { error: DENIED };

  const id = formData.get("id");
  const to = formData.get("to");
  // 관리자 본인은 대상에서 제외한다 (ADR-0006 §2)
  if (typeof id !== "string" || typeof to !== "string" || !UUID.test(id) || !isStatus(to) || id === user.id) {
    return { error: DENIED };
  }

  // 관리자 확인을 마친 뒤에만 secret 키 클라이언트를 쓴다
  const admin = createAdminClient();
  const { data: target, error } = await admin.from("profiles").select("email, status").eq("id", id).maybeSingle();
  if (error) {
    console.error("admin profile read failed", error.code);
    return { error: SERVER_ERROR };
  }
  if (!target || to === "pending" || !canTransition(target.status, to)) {
    refresh();
    return { error: ALREADY };
  }

  // 조회한 상태 그대로일 때만 바꾼다. 그 사이 다른 창에서 처리됐으면 바뀐 행이 없다.
  const { data: updated, error: updateError } = await admin
    .from("profiles")
    .update({ status: to })
    .eq("id", id)
    .eq("status", target.status)
    .select("id");
  if (updateError) {
    console.error("admin status update failed", updateError.code);
    return { error: SERVER_ERROR };
  }

  refresh();
  if (!updated || updated.length === 0) return { error: ALREADY };
  return { message: DONE[to](target.email) };
}
