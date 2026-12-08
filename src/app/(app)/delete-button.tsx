"use client";

import { deleteBookmark } from "./actions";

// 삭제 전에 확인을 받는다 (UI_DESIGN §4.4, FR-6)
export function DeleteButton({ id }: { id: string }) {
  return (
    <form
      action={deleteBookmark}
      onSubmit={(event) => {
        if (!window.confirm("이 북마크를 삭제할까요?")) event.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="rounded px-2 py-1 text-red-600 hover:bg-red-50">
        삭제
      </button>
    </form>
  );
}
