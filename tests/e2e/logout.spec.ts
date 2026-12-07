// 로그아웃(FR-1, UI_DESIGN §4.2, §4.3)과 세션 쿠키 속성(NFR-5)
import { expect, test, type BrowserContext } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { combineChunks, createChunks, stringFromBase64URL, stringToBase64URL } from "@supabase/ssr";
import { signInBrowser } from "../helpers/e2e";
import { env, SEED_PASSWORD, SEED_USERS } from "../helpers/seed";

const isAuthCookie = (name: string) => /^sb-.+-auth-token(\.\d+)?$/.test(name);

test("[FR-1] carol(pending)은 승인 대기 화면의 로그아웃 버튼으로 로그아웃한다", async ({ page, context }) => {
  await signInBrowser(context, "carol");
  await page.goto("/pending");
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page).toHaveURL("/login");
  expect((await context.cookies()).filter((c) => isAuthCookie(c.name))).toEqual([]);
  await page.goto("/pending");
  await expect(page).toHaveURL("/login");
});

test("[FR-1] dave(revoked)는 접근 거부 화면의 로그아웃 버튼으로 로그아웃한다", async ({ page, context }) => {
  await signInBrowser(context, "dave");
  await page.goto("/denied");
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page).toHaveURL("/login");
  expect((await context.cookies()).filter((c) => isAuthCookie(c.name))).toEqual([]);
  await page.goto("/denied");
  await expect(page).toHaveURL("/login");
});

// 앱이 응답으로 쓴 세션 쿠키를 검사한다 (tests/helpers/e2e.ts 주석).
// 만료된 세션을 HttpOnly가 아닌 쿠키로 심으면, proxy가 토큰을 갱신하며 세션 쿠키를 앱의 옵션으로 다시 쓴다.
test("[NFR-5] 앱이 쓴 세션 쿠키는 HttpOnly이고 SameSite=Lax다", async ({ page, context }) => {
  const planted = await plantExpiredSession(context);
  await page.goto("/pending");
  await expect(page).toHaveURL("/pending");

  const written = (await context.cookies()).filter((c) => isAuthCookie(c.name));
  expect(written.length).toBeGreaterThan(0);
  expect(written.map((c) => c.value).join()).not.toBe(planted);
  for (const cookie of written) {
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe("Lax");
  }
});

// carol로 로그인한 세션의 expires_at만 과거로 바꿔, 라이브러리와 같은 형식(base64-, 청크)으로 브라우저에 넣는다.
// 반환값은 심은 쿠키 값들을 이어 붙인 문자열이다.
async function plantExpiredSession(context: BrowserContext): Promise<string> {
  const jar = new Map<string, string>();
  const supabase = createServerClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll: () => [],
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email: SEED_USERS.carol.email, password: SEED_PASSWORD });
  if (error) throw error;

  const key = [...jar.keys()].find(isAuthCookie)!.replace(/\.\d+$/, "");
  const encoded = (await combineChunks(key, (name) => jar.get(name)))!;
  const session = JSON.parse(stringFromBase64URL(encoded.replace(/^base64-/, "")));
  session.expires_at = Math.floor(Date.now() / 1000) - 60;

  const chunks = createChunks(key, "base64-" + stringToBase64URL(JSON.stringify(session)));
  await context.addCookies(
    chunks.map((c) => ({ name: c.name, value: c.value, domain: "localhost", path: "/", httpOnly: false })),
  );
  return chunks.map((c) => c.value).join();
}
