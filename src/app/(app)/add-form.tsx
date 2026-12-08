"use client";

import { useActionState } from "react";
import { addBookmark, type AddBookmarkState } from "./actions";

const initialState: AddBookmarkState = { values: { url: "", title: "", tags: "" } };

// 새 북마크 입력 (UI_DESIGN §4.4): 추가 중, 성공(입력란 비움), 입력 오류(입력란 아래 메시지, 값 유지)
// 입력 type은 모두 text다. type="url"이면 브라우저가 먼저 막아 서버의 검증 메시지가 보이지 않는다.
export function AddBookmarkForm() {
  const [state, formAction, pending] = useActionState(addBookmark, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-2 rounded-lg border border-gray-200 p-4">
      <h2 className="font-semibold">새 북마크</h2>
      {state.formError && (
        <p role="alert" className="text-red-600">
          {state.formError}
        </p>
      )}
      <Field label="URL" name="url" inputMode="url" placeholder="https://..." defaultValue={state.values.url} error={state.errors?.url} />
      <Field label="제목" name="title" defaultValue={state.values.title} error={state.errors?.title} />
      <Field
        label="태그"
        name="tags"
        placeholder="react, 공부  (쉼표로 구분)"
        defaultValue={state.values.tags}
        error={state.errors?.tags}
      />
      <div className="flex justify-end">
        <button type="submit" disabled={pending} className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50">
          {pending ? "추가 중…" : "추가"}
        </button>
      </div>
    </form>
  );
}

function Field(props: {
  label: string;
  name: string;
  inputMode?: "url";
  placeholder?: string;
  defaultValue: string;
  error?: string;
}) {
  const id = `bookmark-${props.name}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id}>{props.label}</label>
      <input
        id={id}
        name={props.name}
        type="text"
        inputMode={props.inputMode}
        placeholder={props.placeholder}
        defaultValue={props.defaultValue}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={props.error ? `${id}-error` : undefined}
        className="rounded border border-gray-300 p-2 text-base"
      />
      {props.error && (
        <p id={`${id}-error`} className="text-red-600">
          {props.error}
        </p>
      )}
    </div>
  );
}
