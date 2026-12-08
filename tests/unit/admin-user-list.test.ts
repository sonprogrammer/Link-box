// 사용자 관리 목록의 빈 상태와 탭별 버튼 (UI_DESIGN §4.5). e2e에서는 다른 테스트가 남긴 사용자 때문에
// 탭이 비어 있다고 보장할 수 없으므로 컴포넌트를 직접 그려서 확인한다.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
import type { ProfileStatus } from "@/lib/auth";

vi.mock("@/app/admin/actions", () => ({ changeStatus: vi.fn() }));
const { UserList } = await import("@/app/admin/user-list");

const render = (status: ProfileStatus, users: { id: string; email: string; created_at: string }[], empty = "비어 있음") =>
  renderToStaticMarkup(createElement(UserList, { status, users, empty }));

const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

const USER = { id: "00000000-0000-0000-0000-0000000000c0", email: "carol@example.com", created_at: "2026-12-06T03:00:00Z" };

describe("UserList", () => {
  test("[FR-8] 탭에 사용자가 없으면 탭의 빈 상태 문구를 보여 준다", () => {
    const html = render("rejected", [], "거절된 사용자가 없습니다.");
    expect(html).toContain("거절된 사용자가 없습니다.");
    expect(html).not.toContain("<li");
  });

  test.each([
    ["pending", ["승인", "거절"]],
    ["approved", ["회수"]],
    ["rejected", ["승인"]],
    ["revoked", ["다시 승인"]],
  ] as const)("[FR-8][FR-9] %s 탭의 버튼은 %j 이다", (status, expected) => {
    const html = render(status, [USER]);
    expect(html).toContain("carol@example.com");
    expect(html).toContain("12월 6일 가입");
    expect(buttons(html)).toEqual(expected);
  });
});
