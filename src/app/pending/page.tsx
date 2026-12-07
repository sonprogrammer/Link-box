import { Suspense } from "react";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/auth/actions";

// 승인 대기 화면 (UI_DESIGN §4.2, FR-7). 이 화면으로 보내는 판단은 proxy가 한다.
// 새로고침하면 proxy가 상태를 다시 확인하고, 승인됐으면 /로 보낸다.
export default function PendingPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-lg border border-zinc-200 p-8">
        <h1 className="text-xl font-semibold">승인을 기다리고 있습니다</h1>
        <p className="text-zinc-600">관리자가 승인하면 사용할 수 있습니다.</p>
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
