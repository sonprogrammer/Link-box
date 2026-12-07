import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";

// 세션 갱신과 상태별 분기 (ARCH §5, UI_DESIGN §3).
// 화면 분기일 뿐 인가의 전부가 아니다. Server Action과 DB(RLS)도 각자 확인한다.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  // 토큰을 갱신하면 라이브러리가 캐시 금지 헤더를 준다. 캐시된 응답으로 다른 사용자에게 세션이 넘어가는 것을 막는다 (T-013 리뷰).
  let refreshHeaders: Record<string, string> = {};

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      // 빠뜨리면 세션 갱신 때 HttpOnly가 아닌 쿠키가 다시 써진다 (NFR-5, T-011 리뷰).
      cookieOptions: { httpOnly: true },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          refreshHeaders = headers ?? {};
          Object.entries(refreshHeaders).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  // getUser()가 세션을 검증하고 필요하면 갱신한다 (S-1). 행이 없거나 못 읽으면 "denied" (S-5).
  const { status } = await getCurrentUser(supabase);
  const { pathname } = request.nextUrl;

  // 콜백은 세션을 만드는 곳이라 상태와 상관없이 통과시킨다. 나중에 /auth/ 아래 경로가 생겨도 통과시키지 않도록 정확히 비교한다.
  if (pathname === "/auth/callback") return response;

  let target: string | null;
  if (status === null) {
    target = pathname === "/login" ? null : "/login";
  } else if (status === "approved") {
    target = ["/login", "/pending", "/denied"].includes(pathname) ? "/" : null;
  } else {
    // pending은 승인 대기, 나머지(rejected, revoked, denied)는 접근 거부로만 보낸다.
    const only = status === "pending" ? "/pending" : "/denied";
    target = pathname === only ? null : only;
  }

  if (!target) return response;

  const redirect = NextResponse.redirect(new URL(target, request.url));
  // 갱신된 세션 쿠키를 리다이렉트 응답에도 옮긴다. 빠뜨리면 브라우저와 서버의 세션이 어긋난다.
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  Object.entries(refreshHeaders).forEach(([key, value]) => redirect.headers.set(key, value));
  return redirect;
}

export const config = {
  // 정적 파일과 이미지 최적화는 제외한다.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
