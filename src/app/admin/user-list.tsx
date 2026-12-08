"use client";

import { useActionState } from "react";
import type { ProfileStatus } from "@/lib/auth";
import { changeStatus, type ChangeStatusState } from "./actions";

export type AdminUser = { id: string; email: string; created_at: string };

type Button = { to: ProfileStatus; label: string; confirm?: (email: string) => string };

// 탭별 버튼 (UI_DESIGN §4.5). ADR-0006 §5의 전이표와 같아야 한다. 서버 액션이 전이를 다시 검사한다.
// [거절]과 [회수]는 확인 후 실행하고, [승인]은 바로 실행한다.
const BUTTONS: Record<ProfileStatus, Button[]> = {
  pending: [
    { to: "approved", label: "승인" },
    { to: "rejected", label: "거절", confirm: (email) => `${email}을 거절할까요?` },
  ],
  approved: [{ to: "revoked", label: "회수", confirm: (email) => `${email}의 접근을 회수할까요?` }],
  rejected: [{ to: "approved", label: "승인" }],
  revoked: [{ to: "approved", label: "다시 승인" }],
};

const dateFormat = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", timeZone: "Asia/Seoul" });

// 처리 결과 메시지는 목록이 새로 그려져도 남도록 탭 단위로 하나의 상태에 둔다.
export function UserList({ status, users, empty }: { status: ProfileStatus; users: AdminUser[]; empty: string }) {
  const [state, formAction, pending] = useActionState<ChangeStatusState, FormData>(changeStatus, {});

  return (
    <section className="flex flex-col gap-2">
      {state.message && (
        <p role="status" className="text-blue-600">
          {state.message}
        </p>
      )}
      {state.error && (
        <p role="alert" className="text-red-600">
          {state.error}
        </p>
      )}
      {users.length === 0 ? (
        <p className="text-gray-500">{empty}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-gray-200">
          {users.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="break-all">{user.email}</span>
              <span className="text-sm text-gray-500">{dateFormat.format(new Date(user.created_at))} 가입</span>
              <div className="flex gap-2">
                {BUTTONS[status].map((button) => (
                  <form
                    key={button.to}
                    action={formAction}
                    onSubmit={(event) => {
                      if (button.confirm && !window.confirm(button.confirm(user.email))) event.preventDefault();
                    }}
                  >
                    <input type="hidden" name="id" value={user.id} />
                    <input type="hidden" name="to" value={button.to} />
                    <button
                      type="submit"
                      disabled={pending}
                      className={
                        button.confirm
                          ? "rounded px-2 py-1 text-red-600 hover:bg-red-50 disabled:opacity-50"
                          : "rounded bg-blue-600 px-2 py-1 text-white disabled:opacity-50"
                      }
                    >
                      {button.label}
                    </button>
                  </form>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
