// e2e용: 시드 사용자로 로그인한 세션을 Playwright 브라우저에 넣는다 (TEST_PLAN §5)
// 쿠키 형식을 직접 만들지 않고, @supabase/ssr이 만든 쿠키를 그대로 넣는다.
// 세션을 심기만 한다. 쿠키 속성(HttpOnly 등, NFR-5) 검증은 이 쿠키가 아니라 앱이 응답으로 쓴 쿠키로 한다.
import type { BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { env, SEED_PASSWORD, SEED_USERS, type SeedUser } from "./seed";

export async function signInBrowser(context: BrowserContext, user: SeedUser): Promise<void> {
  const cookies: { name: string; value: string }[] = [];
  const supabase = createServerClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll: () => [],
      setAll: (list) => {
        cookies.push(...list.map(({ name, value }) => ({ name, value })));
      },
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email: SEED_USERS[user].email, password: SEED_PASSWORD });
  if (error) throw error;
  await context.addCookies(cookies.map((c) => ({ ...c, domain: "localhost", path: "/" })));
}
