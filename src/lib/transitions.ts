import type { ProfileStatus } from "@/lib/auth";

// 관리자가 할 수 있는 상태 전이 (ADR-0006 §5). (없음) → pending은 가입 트리거가 하므로 여기 없다.
// 표에 없는 전이(예: 어떤 상태든 pending으로 되돌리기)는 허용하지 않는다.
const ALLOWED: Record<ProfileStatus, readonly ProfileStatus[]> = {
  pending: ["approved", "rejected"],
  approved: ["revoked"],
  rejected: ["approved"],
  revoked: ["approved"],
};

export function canTransition(from: ProfileStatus, to: ProfileStatus): boolean {
  return Object.hasOwn(ALLOWED, from) && ALLOWED[from].includes(to);
}
