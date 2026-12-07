import { Suspense } from "react";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/auth/actions";

// 접근 거부 화면 (UI_DESIGN §4.3, FR-7). 이 화면으로 보내는 판단은 proxy가 한다.
// 거절(rejected)과 회수(revoked)를 구분해 보여 주지 않는다.
export default function DeniedPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-lg border border-zinc-200 p-8">
        <h1 className="text-xl font-semibold">접근할 수 없습니다</h1>
        <p className="text-zinc-600">이 계정은 사용 권한이 없습니다.</p>
        <Suspense>
          <AccountEmail />
        </Suspense>
        <form action={signOut} className="flex justify-end">
          <button type="submit" className="rounded border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-100">
            로그아웃
          </button>
        </form>
      </div>
    </main>
  );
}

// 쿠키를 읽으므로 요청마다 다르다. Suspense 안에서 읽는다 (cacheComponents).
// supabase-js가 세션 확인에 Date.now()를 쓰므로 그 전에 io()로 요청 시점 렌더링임을 알린다.
async function AccountEmail() {
  await io();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return null;
  return <p className="text-sm text-zinc-500">로그인 계정: {user.email}</p>;
}
