import { describe, expect, test } from "vitest";
import { safeRedirectPath } from "@/app/auth/callback/safe-redirect";

describe("safeRedirectPath", () => {
  test("[S-6] 내부 경로 /ok는 그대로 허용한다", () => {
    expect(safeRedirectPath("/ok")).toBe("/ok");
  });

  test("[S-6] 내부 경로의 쿼리와 해시는 유지한다", () => {
    expect(safeRedirectPath("/?q=react#top")).toBe("/?q=react#top");
  });

  test("[S-6] //evil.com (프로토콜 상대 URL)은 /로 보낸다", () => {
    expect(safeRedirectPath("//evil.com")).toBe("/");
  });

  test("[S-6] https://evil.com (다른 도메인)은 /로 보낸다", () => {
    expect(safeRedirectPath("https://evil.com")).toBe("/");
  });

  test("[S-6] 브라우저가 //로 해석하는 변형도 /로 보낸다", () => {
    for (const next of ["/\\evil.com", "\\\\evil.com", "/\t/evil.com", "/\n/evil.com", " //evil.com"]) {
      expect(safeRedirectPath(next), next).toBe("/");
    }
  });

  test("[S-6] . 이나 .. 이 정리되면 //가 되는 경로도 이 앱 밖으로 보내지 않는다", () => {
    const origin = "http://localhost:3000";
    for (const next of ["/.//evil.com", "/..//evil.com", "/a/..//evil.com", "/%2e//evil.com", "/./\\evil.com"]) {
      const result = safeRedirectPath(next);
      expect(new URL(result, origin).origin, `${next} → ${result}`).toBe(origin);
    }
  });

  test("[S-6] /로 시작하지 않는 값은 /로 보낸다", () => {
    for (const next of ["evil.com", "javascript:alert(1)", ""]) {
      expect(safeRedirectPath(next), next).toBe("/");
    }
  });

  test("[S-6] 값이 없으면 /로 보낸다", () => {
    expect(safeRedirectPath(null)).toBe("/");
    expect(safeRedirectPath(undefined)).toBe("/");
  });
});
