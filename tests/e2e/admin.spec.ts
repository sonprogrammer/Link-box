// 사용자 관리 화면 (UI_DESIGN §4.5): 승인, 거절, 회수, 재승인, 관리자 아닌 사람의 접근 차단
import { expect, test, type BrowserContext, type Page, type Request } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { signInBrowser } from "../helpers/e2e";
import { env, SEED_USERS } from "../helpers/seed";

// 다른 e2e 파일이 시드 사용자(carol pending, dave revoked)의 상태에 기대고 있고 파일끼리는 동시에 돈다.
// 그래서 상태를 바꾸는 대상은 테스트마다 새로 만든 사용자로 하고, 끝나면 지운다 (profiles, bookmarks는 cascade로 지워진다).
// 사용자 생성·상태 준비·DB 확인은 secret 키 클라이언트로 한다 (RLS 우회, 준비와 확인용이지 공격자 경로가 아니다).
const service = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const PASSWORD = "local-test-password-admin-e2e";

type TempUser = { id: string; email: string };
let created: TempUser[] = [];

async function createUser(status: "pending" | "approved" = "pending"): Promise<TempUser> {
  const email = `t030-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  const user = { id: data.user.id, email };
  created.push(user);
  if (status !== "pending") await setStatus(user, status);
  return user;
}

async function setStatus(user: TempUser, status: string) {
  const { error } = await service.from("profiles").update({ status }).eq("id", user.id);
  if (error) throw error;
}

async function statusOf(user: TempUser) {
  const { data, error } = await service.from("profiles").select("status").eq("id", user.id).single();
  if (error) throw error;
  return data.status as string;
}

// tests/helpers/e2e.ts의 signInBrowser와 같은 방법이다. 시드 사용자가 아닌 임시 사용자로 로그인한다.
async function signInAs(context: BrowserContext, user: TempUser) {
  const cookies: { name: string; value: string }[] = [];
  const supabase = createServerClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    cookies: { getAll: () => [], setAll: (list) => void cookies.push(...list.map(({ name, value }) => ({ name, value }))) },
  });
  const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: PASSWORD });
  if (error) throw error;
  await context.addCookies(cookies.map((c) => ({ ...c, domain: "localhost", path: "/" })));
}

test.afterEach(async () => {
  for (const user of created) await service.auth.admin.deleteUser(user.id);
  created = [];
});

const row = (page: Page, user: TempUser) => page.getByRole("listitem").filter({ hasText: user.email });

async function openAdmin(page: Page, context: BrowserContext, tab = "") {
  await signInBrowser(context, "admin");
  await page.goto("/admin" + (tab ? `?tab=${tab}` : ""));
  await expect(page.getByRole("heading", { name: "사용자 관리" })).toBeVisible();
}

test("[S-3][NFR-8] alice(approved, 관리자 아님)가 /admin에 접근하면 /로 간다", async ({ page, context }) => {
  await signInBrowser(context, "alice");
  await page.goto("/admin");
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "사용자 관리" })).toHaveCount(0);
});

// 비관리자에게는 redirect 전에 200 스트리밍으로 껍데기가 먼저 나간다. 그 응답에 사용자 목록이 섞이지 않았는지 본문으로 확인한다.
test("[S-3] alice가 /admin을 요청해도 응답 본문에 다른 사용자의 이메일이 없다", async ({ context, browser }) => {
  const user = await createUser();
  const others = [SEED_USERS.bob.email, SEED_USERS.carol.email, user.email];

  // 같은 요청을 관리자가 보내면 이메일이 본문에 들어 있다 (아래 단언이 헛돌지 않는다는 확인)
  const adminContext = await browser.newContext();
  await signInBrowser(adminContext, "admin");
  const adminBodies = await Promise.all(
    ["/admin", "/admin?tab=approved"].map(async (path) => (await adminContext.request.get(path)).text()),
  );
  for (const email of others) expect(adminBodies.join("")).toContain(email);
  await adminContext.close();

  await signInBrowser(context, "alice");
  for (const path of ["/admin", "/admin?tab=pending", "/admin?tab=approved"]) {
    const body = await (await context.request.get(path)).text();
    for (const email of others) expect(body, `${path}: ${email}`).not.toContain(email);
  }
});

// 빈 상태 문구는 tests/unit/admin-user-list.test.ts에서 확인한다 (db 테스트가 남긴 사용자 때문에 비어 있는 탭을 보장할 수 없다).
test("[NFR-8] 관리자 화면은 상태별 탭을 보여 주고 관리자 본인은 목록에 없다", async ({ page, context }) => {
  await openAdmin(page, context, "approved");
  // 시드의 alice, bob은 승인 탭에 있고, 관리자 본인은 없다
  await expect(page.getByRole("listitem").filter({ hasText: SEED_USERS.alice.email })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: SEED_USERS.bob.email })).toBeVisible();
  await expect(page.getByText(SEED_USERS.admin.email)).toHaveCount(0);

  await page.getByRole("link", { name: /^회수/ }).click();
  await expect(page.getByRole("listitem").filter({ hasText: SEED_USERS.dave.email })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: SEED_USERS.dave.email }).getByRole("button", { name: "다시 승인" })).toBeVisible();

  await page.getByRole("link", { name: /^대기/ }).click();
  await expect(page).toHaveURL("/admin?tab=pending");
  await expect(page.getByRole("listitem").filter({ hasText: SEED_USERS.carol.email }).getByRole("button", { name: "거절" })).toBeVisible();

  await page.getByRole("link", { name: "← 북마크" }).click();
  await expect(page).toHaveURL("/");
});

test("[FR-8] 관리자는 대기 사용자를 승인하고, 승인된 사용자는 북마크 화면을 쓴다", async ({ page, context, browser }) => {
  const user = await createUser();
  await openAdmin(page, context);
  await row(page, user).getByRole("button", { name: "승인" }).click();

  await expect(page.getByText(`${user.email}을 승인했습니다.`)).toBeVisible();
  await expect(row(page, user)).toHaveCount(0);
  expect(await statusOf(user)).toBe("approved");

  await page.getByRole("link", { name: /^승인/ }).click();
  await expect(row(page, user).getByRole("button", { name: "회수" })).toBeVisible();

  const userContext = await browser.newContext();
  await signInAs(userContext, user);
  const userPage = await userContext.newPage();
  await userPage.goto("/");
  await expect(userPage).toHaveURL("/");
  await expect(userPage.getByRole("heading", { name: "Bookmarks" })).toBeVisible();
  await userContext.close();
});

test("[FR-8] 관리자는 확인을 받은 뒤 대기 사용자를 거절하고, 거절된 사용자는 접근 거부 화면으로 간다", async ({
  page,
  context,
  browser,
}) => {
  const user = await createUser();
  await openAdmin(page, context);

  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe(`${user.email}을 거절할까요?`);
    void dialog.dismiss();
  });
  await row(page, user).getByRole("button", { name: "거절" }).click();
  await expect(row(page, user)).toBeVisible();
  expect(await statusOf(user)).toBe("pending");

  page.once("dialog", (dialog) => void dialog.accept());
  await row(page, user).getByRole("button", { name: "거절" }).click();
  await expect(page.getByText(`${user.email}을 거절했습니다.`)).toBeVisible();
  await expect(row(page, user)).toHaveCount(0);
  expect(await statusOf(user)).toBe("rejected");

  const userContext = await browser.newContext();
  await signInAs(userContext, user);
  const userPage = await userContext.newPage();
  await userPage.goto("/");
  await expect(userPage).toHaveURL("/denied");
  await userContext.close();
});

test("[FR-9] 회수하면 접근 거부 화면으로 가고, 다시 승인하면 기존 북마크가 그대로 보인다", async ({
  page,
  context,
  browser,
}) => {
  const user = await createUser("approved");
  const userContext = await browser.newContext();
  await signInAs(userContext, user);
  const userPage = await userContext.newPage();

  // 사용자가 자기 북마크를 하나 만든다
  await userPage.goto("/");
  await userPage.getByLabel("URL").fill("https://keep.example.com/");
  await userPage.getByLabel("제목").fill("회수돼도 남을 북마크");
  await userPage.getByRole("button", { name: "추가" }).click();
  await expect(userPage.getByRole("link", { name: "회수돼도 남을 북마크" })).toBeVisible();

  // 회수
  await openAdmin(page, context, "approved");
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe(`${user.email}의 접근을 회수할까요?`);
    void dialog.accept();
  });
  await row(page, user).getByRole("button", { name: "회수" }).click();
  await expect(page.getByText(`${user.email}의 접근을 회수했습니다.`)).toBeVisible();
  expect(await statusOf(user)).toBe("revoked");

  await userPage.goto("/");
  await expect(userPage).toHaveURL("/denied");

  // 북마크는 지워지지 않았다
  const kept = await service.from("bookmarks").select("title").eq("user_id", user.id);
  expect(kept.error).toBeNull();
  expect(kept.data).toEqual([{ title: "회수돼도 남을 북마크" }]);

  // 재승인
  await page.getByRole("link", { name: /^회수/ }).click();
  await row(page, user).getByRole("button", { name: "다시 승인" }).click();
  await expect(page.getByText(`${user.email}을 승인했습니다.`)).toBeVisible();
  expect(await statusOf(user)).toBe("approved");

  await userPage.goto("/");
  await expect(userPage).toHaveURL("/");
  await expect(userPage.getByRole("link", { name: "회수돼도 남을 북마크" })).toBeVisible();
  await userContext.close();
});

test("[FR-8] 다른 창에서 이미 처리된 사용자를 처리하면 안내하고 목록을 새로 고친다", async ({ page, context }) => {
  const user = await createUser();
  await openAdmin(page, context);
  await expect(row(page, user)).toBeVisible();

  // 화면을 연 뒤 다른 창에서 승인됐다
  await setStatus(user, "approved");

  page.once("dialog", (dialog) => void dialog.accept());
  await row(page, user).getByRole("button", { name: "거절" }).click();
  await expect(page.getByText("이미 처리된 사용자입니다. 목록을 새로 고쳤습니다.")).toBeVisible();
  await expect(row(page, user)).toHaveCount(0);
  expect(await statusOf(user)).toBe("approved");
});

// Server Action은 화면과 상관없이 POST로 직접 불릴 수 있다. 관리자가 보내려던 승인 요청(액션 ID, 본문)을 붙잡아
// 서버로 보내지 않고, alice(approved, 관리자 아님)의 세션으로 다시 보낸다. alice는 proxy를 통과하므로
// 액션 안의 관리자 확인(S-3)이 막아야 한다.
const isActionPost = (r: Request) => r.method() === "POST" && !!r.headers()["next-action"];

test("[S-3][NFR-8] alice가 관리자 승인 Server Action을 직접 호출하면 거부되고 상태는 그대로다", async ({
  page,
  context,
  browser,
}) => {
  const user = await createUser();

  let captured: Request | undefined;
  await page.route(
    (url) => url.pathname === "/admin",
    async (route) => {
      if (isActionPost(route.request())) {
        captured = route.request();
        await route.abort();
      } else {
        await route.continue();
      }
    },
  );
  await openAdmin(page, context);
  await row(page, user).getByRole("button", { name: "승인" }).click();
  await expect.poll(() => captured).toBeDefined();
  expect(captured!.postDataBuffer()!.toString("utf8")).toContain(user.id);

  const aliceContext = await browser.newContext();
  await signInBrowser(aliceContext, "alice");
  const headers = captured!.headers();
  const response = await aliceContext.request.post("/admin", {
    headers: {
      "next-action": headers["next-action"],
      "content-type": headers["content-type"],
      origin: "http://localhost:3000",
      accept: "text/x-component",
    },
    data: captured!.postDataBuffer()!,
    maxRedirects: 0,
  });
  expect(response.status()).toBe(200);
  expect(await response.text()).toContain("권한이 없습니다.");
  await aliceContext.close();

  expect(await statusOf(user)).toBe("pending");
});
