// 상태 전이표 (ADR-0006 §5). 표에 있는 전이만 허용하고 나머지는 모두 막는다.
import { describe, expect, test } from "vitest";
import type { ProfileStatus } from "@/lib/auth";
import { canTransition } from "@/lib/transitions";

const STATUSES: ProfileStatus[] = ["pending", "approved", "rejected", "revoked"];

// (없음) → pending은 가입 트리거가 하므로 관리자 전이에 포함하지 않는다 (tests/db/profiles.test.ts).
const ALLOWED: [ProfileStatus, ProfileStatus, string][] = [
  ["pending", "approved", "관리자 승인"],
  ["pending", "rejected", "관리자 거절"],
  ["approved", "revoked", "관리자 회수"],
  ["rejected", "approved", "관리자 승인"],
  ["revoked", "approved", "관리자 재승인"],
];

const isAllowed = (from: ProfileStatus, to: ProfileStatus) => ALLOWED.some(([f, t]) => f === from && t === to);
const FORBIDDEN = STATUSES.flatMap((from) => STATUSES.map((to) => [from, to] as const)).filter(
  ([from, to]) => !isAllowed(from, to),
);

describe("canTransition", () => {
  test.each(ALLOWED)("[FR-8][FR-9] %s → %s 는 허용한다 (%s)", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  test.each(STATUSES)("[FR-8][FR-9] %s → pending 으로 되돌리는 전이는 막는다", (from) => {
    expect(canTransition(from, "pending")).toBe(false);
  });

  test.each(FORBIDDEN)("[FR-8][FR-9] 표에 없는 전이 %s → %s 는 막는다", (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });

  test("[FR-8][FR-9] 알 수 없는 상태 값은 막는다", () => {
    expect(canTransition("pending", "deleted" as ProfileStatus)).toBe(false);
    expect(canTransition("toString" as ProfileStatus, "approved")).toBe(false);
  });
});
