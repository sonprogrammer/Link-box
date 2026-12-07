import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdmin } from "@/lib/auth";
import { safeRedirectPath } from "./safe-redirect";

// 구글 로그인 콜백 (FR-1): 코드를 세션으로 바꾸고, 관리자면 매 로그인 시 approved로 맞춘다 (ADR-0003, ADR-0006 §2).
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeRedirectPath(searchParams.get("next"));
  const loginFailed = () => NextResponse.redirect(new URL("/login?error=1", origin));

  // 사용자가 취소하면 code 대신 error가 온다.
  if (!code) return loginFailed();

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return loginFailed();

  // 인가 판단은 getUser() 결과로만 한다 (S-1).
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return loginFailed();

  if (isAdmin(user)) {
    // 실패해도 로그인은 진행한다. 상태가 approved가 아니면 proxy가 승인 대기/거부 화면으로 보낸다 (fail-closed).
    const { error } = await createAdminClient().from("profiles").update({ status: "approved" }).eq("id", user.id);
    // 원인을 찾을 단서만 남긴다. 키나 토큰은 넣지 않는다 (S-16).
    if (error) console.error("[auth/callback] 관리자 자동 승인 실패:", error.code, error.message);
  }

  return NextResponse.redirect(new URL(next, origin));
}
