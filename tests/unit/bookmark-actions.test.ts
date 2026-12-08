// 북마크 Server Action의 승인 확인 (S-4). e2e에서는 proxy가 먼저 돌려보내서 액션 안의 확인까지 닿지 못하므로
// 사용자 확인과 Supabase 클라이언트를 바꿔 끼워 액션만 직접 부른다.
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { CurrentUser } from "@/lib/auth";

const getCurrentUser = vi.fn<() => Promise<CurrentUser>>();
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => getCurrentUser() }));

const insert = vi.fn(async () => ({ error: null }));
const eq = vi.fn(async () => ({ error: null }));
const del = vi.fn(() => ({ eq }));
const from = vi.fn(() => ({ insert, delete: del }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from }) }));

// refresh()는 요청 밖에서 부르면 실패하므로 아무 일도 하지 않게 바꾼다
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { addBookmark, deleteBookmark } = await import("@/app/(app)/actions");

const BOOKMARK_ID = "11111111-1111-4111-8111-111111111111";

function addForm() {
  const form = new FormData();
  form.set("url", "https://example.com/");
  form.set("title", "제목");
  form.set("tags", "a,b");
  return form;
}

function deleteForm() {
  const form = new FormData();
  form.set("id", BOOKMARK_ID);
  return form;
}

const someUser = { id: "00000000-0000-0000-0000-0000000000c0" } as never;
const asUser = (status: Exclude<CurrentUser["status"], null>): CurrentUser => ({ user: someUser, status });

const NOT_APPROVED: [string, CurrentUser][] = [
  ["로그인하지 않음(null)", { user: null, status: null }],
  ["pending", asUser("pending")],
  ["rejected", asUser("rejected")],
  ["revoked", asUser("revoked")],
  ["denied", asUser("denied")],
];

beforeEach(() => vi.clearAllMocks());

describe("addBookmark", () => {
  test.each(NOT_APPROVED)("[S-4] 상태가 %s이면 insert하지 않고 권한 없음을 돌려준다", async (_name, current) => {
    getCurrentUser.mockResolvedValue(current);
    const result = await addBookmark({ values: { url: "", title: "", tags: "" } }, addForm());
    expect(insert).not.toHaveBeenCalled();
    expect(result.formError).toBe("권한이 없습니다.");
  });

  test("[S-4] 상태가 approved일 때만 insert한다", async () => {
    getCurrentUser.mockResolvedValue(asUser("approved"));
    const result = await addBookmark({ values: { url: "", title: "", tags: "" } }, addForm());
    expect(from).toHaveBeenCalledWith("bookmarks");
    expect(insert).toHaveBeenCalledExactlyOnceWith({ url: "https://example.com/", title: "제목", tags: ["a", "b"] });
    expect(result.formError).toBeUndefined();
  });
});

describe("deleteBookmark", () => {
  test.each(NOT_APPROVED)("[S-4] 상태가 %s이면 delete하지 않는다", async (_name, current) => {
    getCurrentUser.mockResolvedValue(current);
    await deleteBookmark(deleteForm());
    expect(del).not.toHaveBeenCalled();
    expect(eq).not.toHaveBeenCalled();
  });

  test("[S-4] 상태가 approved일 때만 delete한다", async () => {
    getCurrentUser.mockResolvedValue(asUser("approved"));
    await deleteBookmark(deleteForm());
    expect(from).toHaveBeenCalledWith("bookmarks");
    expect(del).toHaveBeenCalledOnce();
    expect(eq).toHaveBeenCalledExactlyOnceWith("id", BOOKMARK_ID);
  });
});
