"use server";

import { refresh } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { areValidTags, isValidTitle, isValidUrl, normalizeTags } from "@/lib/validation";

export type AddBookmarkState = {
  // 입력란별 오류 메시지 (UI_DESIGN §4.4 입력 오류 메시지)
  errors?: { url?: string; title?: string; tags?: string };
  // 화면 위에 보이는 메시지 (권한 없음, 서버 오류)
  formError?: string;
  // 오류일 때 입력한 값을 유지하기 위해 돌려준다. 성공하면 빈 값이라 입력란이 비워진다.
  values: { url: string; title: string; tags: string };
};

const DENIED = "권한이 없습니다.";
const SERVER_ERROR = "문제가 생겼습니다. 잠시 후 다시 시도해 주세요.";
const EMPTY = { url: "", title: "", tags: "" };

const length = (s: string) => [...s].length;
const field = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

// S-4: Server Action은 직접 호출될 수 있으므로 화면(proxy)과 별개로 승인된 사용자인지 먼저 확인한다 (S-1: getUser).
async function approvedClient() {
  const supabase = await createClient();
  const { status } = await getCurrentUser(supabase);
  return status === "approved" ? supabase : null;
}

// 북마크 추가 (FR-2, FR-3): 사용자 확인 → 검증 → 저장
export async function addBookmark(_prev: AddBookmarkState, formData: FormData): Promise<AddBookmarkState> {
  const values = { url: field(formData, "url"), title: field(formData, "title"), tags: field(formData, "tags") };

  const supabase = await approvedClient();
  if (!supabase) return { formError: DENIED, values };

  const url = values.url.trim();
  const title = values.title.trim();
  const tags = normalizeTags(values.tags.split(","));

  const errors: NonNullable<AddBookmarkState["errors"]> = {};
  if (url === "") errors.url = "URL을 입력해 주세요.";
  else if (length(url) > 2048) errors.url = "URL이 너무 깁니다.";
  else if (!isValidUrl(url)) errors.url = "http:// 또는 https://로 시작하는 주소만 저장할 수 있습니다.";

  if (title === "") errors.title = "제목을 입력해 주세요.";
  else if (!isValidTitle(values.title)) errors.title = "제목은 200자까지 입력할 수 있습니다.";

  if (tags.length > 10) errors.tags = "태그는 10개까지 달 수 있습니다.";
  else if (!areValidTags(tags)) errors.tags = "태그는 30자까지 입력할 수 있습니다.";

  if (Object.keys(errors).length > 0) return { errors, values };

  // user_id, created_at은 보내지 않는다. DB 기본값(auth.uid(), now())으로 채워지고, insert 권한도 이 세 컬럼뿐이다.
  const { error } = await supabase.from("bookmarks").insert({ url, title, tags });
  if (error) {
    console.error("bookmark insert failed", error.code);
    return { formError: SERVER_ERROR, values };
  }

  refresh();
  return { values: EMPTY };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 북마크 삭제 (FR-6). 확인 창은 화면이 띄운다. 본인 북마크만 지워지는 것은 RLS가 보장한다 (NFR-7).
export async function deleteBookmark(formData: FormData): Promise<void> {
  const supabase = await approvedClient();
  if (!supabase) return;

  const id = field(formData, "id");
  if (!UUID.test(id)) return;

  const { error } = await supabase.from("bookmarks").delete().eq("id", id);
  if (error) console.error("bookmark delete failed", error.code);
  refresh();
}
