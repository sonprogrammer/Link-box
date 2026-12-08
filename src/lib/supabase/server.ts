import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// 서버 컴포넌트, Server Actions, Route Handler용 클라이언트 (publishable 키 + 사용자 세션).
// 세션 쿠키는 브라우저 JS가 읽지 못하게 httpOnly로 둔다 (NFR-5, ADR-0006 §7).
// secure는 라이브러리 기본값에 없다. 로컬(http)에서는 끄고 배포(production)에서만 켠다 (NFR-5).
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === "production" },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // 서버 컴포넌트에서는 쿠키를 쓸 수 없다. 세션 갱신은 proxy가 한다.
          }
        },
      },
    },
  );
}
