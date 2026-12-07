import { describe, expect, test } from "vitest";
import { redirectTarget } from "@/lib/routing";

describe("redirectTarget", () => {
  test("[FR-1] 로그인하지 않으면 /login으로, /login은 그대로", () => {
    expect(redirectTarget(null, "/")).toBe("/login");
    expect(redirectTarget(null, "/admin")).toBe("/login");
    expect(redirectTarget(null, "/login")).toBeNull();
  });

  test("[FR-7] pending은 어디로 가든 /pending만 본다", () => {
    for (const path of ["/", "/admin", "/login", "/denied"]) expect(redirectTarget("pending", path), path).toBe("/pending");
    expect(redirectTarget("pending", "/pending")).toBeNull();
  });

  test("[S-5] rejected, revoked, 프로필 없음(denied)은 /denied만 본다", () => {
    for (const status of ["rejected", "revoked", "denied"] as const) {
      for (const path of ["/", "/admin", "/login", "/pending"]) {
        expect(redirectTarget(status, path), `${status} ${path}`).toBe("/denied");
      }
      expect(redirectTarget(status, "/denied")).toBeNull();
    }
  });

  test("[FR-7] approved가 /login, /pending, /denied에 오면 /로, 나머지는 그대로", () => {
    for (const path of ["/login", "/pending", "/denied"]) expect(redirectTarget("approved", path), path).toBe("/");
    expect(redirectTarget("approved", "/")).toBeNull();
  });
});
