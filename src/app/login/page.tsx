import { Suspense } from "react";
import { signInWithGoogle } from "./actions";

// 로그인 화면 (UI_DESIGN §4.1): 기본 / 로그인 실패 두 상태.
// searchParams는 요청마다 다르므로 Suspense 안에서 읽는다 (cacheComponents).
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="flex w-full max-w-sm flex-col items-center gap-6 rounded-lg border border-zinc-200 p-8">
        <h1 className="text-2xl font-semibold">Bookmarks</h1>
        <Suspense>
          <LoginForm searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function LoginForm({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { error, next } = await searchParams;

  return (
    <>
      <form action={signInWithGoogle}>
        {typeof next === "string" && <input type="hidden" name="next" value={next} />}
        <button
          type="submit"
          className="flex items-center gap-2 rounded-md border border-zinc-300 px-4 py-2 font-medium hover:bg-zinc-50"
        >
          <span aria-hidden="true">G</span>
          구글로 로그인
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          로그인하지 못했습니다. 다시 시도해 주세요.
        </p>
      )}
    </>
  );
}
