import type { CurrentUser } from "@/lib/auth";

// 상태별로 보낼 화면 (ARCH §5, UI_DESIGN §3). null이면 요청한 화면을 그대로 보여 준다.
// proxy가 쓰는 순수 함수라 unit 테스트로 모든 상태를 검사한다.
export function redirectTarget(status: CurrentUser["status"], pathname: string): string | null {
  if (status === null) return pathname === "/login" ? null : "/login";
  if (status === "approved") return ["/login", "/pending", "/denied"].includes(pathname) ? "/" : null;
  // pending은 승인 대기, 나머지(rejected, revoked, denied)는 접근 거부로만 보낸다 (S-5).
  const only = status === "pending" ? "/pending" : "/denied";
  return pathname === only ? null : only;
}
