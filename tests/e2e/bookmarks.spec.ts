// 북마크 화면 (UI_DESIGN §4.4): 목록, 추가, 삭제, 검색, Server Action 직접 호출 차단
import { expect, test, type Browser, type Request } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { signedInClient } from "../helpers/db";
import { env, SEED_USERS } from "../helpers/seed";
import { signInBrowser } from "../helpers/e2e";

// 이 파일의 테스트는 alice의 북마크만 바꾼다. 각 테스트 전에 alice의 북마크를 모두 지운다 (TEST_PLAN §4).
// 준비 데이터는 alice 본인 세션(publishable 키, RLS 적용)으로 넣는다. created_at은 넣은 순서대로 늘어난다.
let alice: SupabaseClient;

test.beforeEach(async ({ context }) => {
  alice = await signedInClient("alice");
  const { error } = await alice.from("bookmarks").delete().not("id", "is", null);
  if (error) throw error;
  await signInBrowser(context, "alice");
});

async function seed(...rows: { url: string; title: string; tags?: string[] }[]) {
  for (const row of rows) {
    const { error } = await alice.from("bookmarks").insert({ tags: [], ...row });
    if (error) throw error;
  }
}

const items = (page: import("@playwright/test").Page) => page.getByRole("listitem");

test("[FR-4] 북마크가 없으면 빈 상태 문구를 보여 준다", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("아직 북마크가 없습니다. 위에서 첫 북마크를 추가해 보세요.")).toBeVisible();
});

test("[FR-4] 북마크를 최신순으로 보여 준다", async ({ page }) => {
  await seed(
    { url: "https://old.example.com/a", title: "오래된 것" },
    { url: "https://new.example.com/b", title: "새 것", tags: ["react"] },
  );
  await page.goto("/");
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).nth(0)).toContainText("새 것");
  await expect(items(page).nth(0)).toContainText("new.example.com");
  await expect(items(page).nth(0)).toContainText("#react");
  await expect(items(page).nth(1)).toContainText("오래된 것");

  const link = page.getByRole("link", { name: "새 것" });
  await expect(link).toHaveAttribute("href", "https://new.example.com/b");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
});

test("[NFR-2] <script>가 든 제목은 글자로만 보이고 실행되지 않는다", async ({ page }) => {
  const title = `<script>window.__xss = 1</script><img src=x onerror="window.__xss = 2">`;
  await seed({ url: "https://example.com/", title });
  await page.goto("/");
  await expect(page.getByRole("link", { name: title })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

test("[FR-2][FR-3] 북마크를 추가하면 입력란이 비고 목록 맨 위에 나온다", async ({ page }) => {
  await seed({ url: "https://old.example.com/", title: "먼저 있던 것" });
  await page.goto("/");
  await page.getByLabel("URL").fill("https://nextjs.org/docs");
  await page.getByLabel("제목").fill("  Next.js 문서  ");
  await page.getByLabel("태그").fill(" React, 공부 ,react, ");
  await page.getByRole("button", { name: "추가" }).click();

  await expect(items(page)).toHaveCount(2);
  const top = items(page).nth(0);
  await expect(top.getByRole("link", { name: "Next.js 문서", exact: true })).toBeVisible();
  await expect(top).toContainText("nextjs.org");
  await expect(top.getByRole("link", { name: "#react" })).toBeVisible();
  await expect(top.getByRole("link", { name: "#공부" })).toBeVisible();
  await expect(page.getByLabel("URL")).toHaveValue("");
  await expect(page.getByLabel("제목")).toHaveValue("");
  await expect(page.getByLabel("태그")).toHaveValue("");

  // 저장된 값: 제목은 앞뒤 공백을 지우고, 태그는 정리해서 저장한다 (UI_DESIGN §4.4)
  const { data } = await alice.from("bookmarks").select("title, tags").eq("url", "https://nextjs.org/docs").single();
  expect(data).toEqual({ title: "Next.js 문서", tags: ["react", "공부"] });
});

test("[FR-2][NFR-1] 잘못된 입력은 입력란 아래에 오류를 보여 주고 입력값을 유지한다", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("URL").fill("javascript:alert(1)");
  await page.getByLabel("태그").fill(Array.from({ length: 11 }, (_, i) => `t${i}`).join(","));
  await page.getByRole("button", { name: "추가" }).click();

  await expect(page.getByText("http:// 또는 https://로 시작하는 주소만 저장할 수 있습니다.")).toBeVisible();
  await expect(page.getByText("제목을 입력해 주세요.")).toBeVisible();
  await expect(page.getByText("태그는 10개까지 달 수 있습니다.")).toBeVisible();
  await expect(page.getByLabel("URL")).toHaveValue("javascript:alert(1)");
  await expect(page.getByText("아직 북마크가 없습니다. 위에서 첫 북마크를 추가해 보세요.")).toBeVisible();

  await page.getByLabel("URL").fill("");
  await page.getByLabel("제목").fill("가".repeat(201));
  await page.getByLabel("태그").fill("a".repeat(31));
  await page.getByRole("button", { name: "추가" }).click();
  await expect(page.getByText("URL을 입력해 주세요.")).toBeVisible();
  await expect(page.getByText("제목은 200자까지 입력할 수 있습니다.")).toBeVisible();
  await expect(page.getByText("태그는 30자까지 입력할 수 있습니다.")).toBeVisible();
  await expect(page.getByLabel("제목")).toHaveValue("가".repeat(201));
});

test("[FR-6] 확인을 받은 뒤에만 북마크를 삭제한다", async ({ page }) => {
  await seed({ url: "https://a.example.com/", title: "남길 것" }, { url: "https://b.example.com/", title: "지울 것" });
  await page.goto("/");
  const target = items(page).filter({ hasText: "지울 것" });

  page.once("dialog", (dialog) => {
    expect(dialog.message()).toBe("이 북마크를 삭제할까요?");
    void dialog.dismiss();
  });
  await target.getByRole("button", { name: "삭제" }).click();
  await expect(items(page)).toHaveCount(2);

  page.once("dialog", (dialog) => void dialog.accept());
  await target.getByRole("button", { name: "삭제" }).click();
  await expect(items(page)).toHaveCount(1);
  await expect(items(page).nth(0)).toContainText("남길 것");
  const { data } = await alice.from("bookmarks").select("title");
  expect(data).toEqual([{ title: "남길 것" }]);
});

test("[FR-5] 제목으로 검색하고, 검색을 지우고, 태그를 눌러 검색한다", async ({ page }) => {
  await seed(
    { url: "https://a.example.com/", title: "Supabase RLS", tags: ["보안"] },
    { url: "https://b.example.com/", title: "Next.js 문서", tags: ["react"] },
  );
  await page.goto("/");
  await page.getByLabel("검색어").fill("  supabase  ");
  await page.getByRole("button", { name: "검색" }).click();
  await expect(page).toHaveURL(/\/\?q=/);
  await expect(items(page)).toHaveCount(1);
  await expect(items(page).nth(0)).toContainText("Supabase RLS");
  await expect(page.getByLabel("검색어")).toHaveValue("supabase");

  await page.getByRole("link", { name: "검색 지우기" }).click();
  await expect(page).toHaveURL("/");
  await expect(items(page)).toHaveCount(2);

  await page.getByRole("link", { name: "#react" }).click();
  await expect(page).toHaveURL("/?q=react");
  await expect(items(page)).toHaveCount(1);
  await expect(items(page).nth(0)).toContainText("Next.js 문서");
});

test("[FR-5] 검색 결과가 없으면 안내와 검색 지우기를 보여 준다", async ({ page }) => {
  await seed({ url: "https://a.example.com/", title: "Supabase RLS" });
  await page.goto("/?q=" + encodeURIComponent("없는말"));
  await expect(page.getByText("'없는말'에 맞는 북마크가 없습니다.")).toBeVisible();
  await expect(items(page)).toHaveCount(0);
  await page.getByRole("link", { name: "검색 지우기" }).click();
  await expect(items(page)).toHaveCount(1);
});

// Server Action은 화면과 상관없이 POST로 직접 불릴 수 있다. alice가 보낸 액션 요청(액션 ID, 본문)을
// carol(pending)의 세션으로 다시 보낸다. proxy가 먼저 /pending으로 돌려보내 액션이 실행되지 않는다 (NFR-4).
// 액션 안의 승인 확인(S-4)은 이 경로로는 닿지 않으므로 tests/unit/bookmark-actions.test.ts에서 확인한다.
// DB 확인은 secret 키 클라이언트로 한다 (RLS 우회, 확인용이지 공격자 경로가 아니다).
const service = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function replayAsCarol(browser: Browser, request: Request, data: Buffer) {
  const carolContext = await browser.newContext();
  await signInBrowser(carolContext, "carol");
  const headers = request.headers();
  const response = await carolContext.request.post("/", {
    headers: {
      "next-action": headers["next-action"],
      "content-type": headers["content-type"],
      origin: "http://localhost:3000",
      accept: "text/x-component",
    },
    data,
    maxRedirects: 0,
  });
  const result = { status: response.status(), location: response.headers()["location"] };
  await carolContext.close();
  return result;
}

const isActionPost = (r: Request) => r.method() === "POST" && !!r.headers()["next-action"];

test("[NFR-4] carol(pending)이 추가 Server Action을 직접 호출하면 /pending으로 돌려보내지고 저장되지 않는다", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.getByLabel("URL").fill("https://alice.example.com/");
  await page.getByLabel("제목").fill("alice가 넣은 것");
  const requestPromise = page.waitForRequest(isActionPost);
  await page.getByRole("button", { name: "추가" }).click();
  const request = await requestPromise;
  await expect(items(page)).toHaveCount(1);

  // alice의 값과 구분되도록 carol이 보내는 값을 바꾼다
  const original = request.postDataBuffer()!.toString("utf8");
  const carolBody = original
    .replaceAll("https://alice.example.com/", "https://carol.example.com/")
    .replaceAll("alice가 넣은 것", "carol이 넣으려는 것");
  expect(carolBody).toContain("https://carol.example.com/");
  expect(carolBody).toContain("carol이 넣으려는 것");
  expect(carolBody).not.toContain("alice");

  const response = await replayAsCarol(browser, request, Buffer.from(carolBody, "utf8"));
  expect(response.status).toBe(307);
  expect(response.location).toBe("/pending");

  const byCarol = await service.from("bookmarks").select("id").eq("user_id", SEED_USERS.carol.id);
  expect(byCarol.error).toBeNull();
  expect(byCarol.data).toEqual([]);
  const byUrl = await service.from("bookmarks").select("id").eq("url", "https://carol.example.com/");
  expect(byUrl.error).toBeNull();
  expect(byUrl.data).toEqual([]);
});

test("[NFR-4] carol(pending)이 삭제 Server Action을 직접 호출하면 /pending으로 돌려보내지고 alice의 북마크는 남는다", async ({
  page,
  browser,
}) => {
  await seed({ url: "https://keep.example.com/", title: "지워지면 안 되는 것" });
  const { data: rows } = await alice.from("bookmarks").select("id");
  expect(rows).toHaveLength(1);
  const id = rows![0].id as string;

  // alice의 삭제 요청은 붙잡아 서버로 보내지 않는다. 행이 남아 있다면 carol의 요청 때문이 아님을 보장하기 위해서다.
  let captured: Request | undefined;
  await page.route(
    (url) => url.pathname === "/",
    async (route) => {
      if (isActionPost(route.request())) {
        captured = route.request();
        await route.abort();
      } else {
        await route.continue();
      }
    },
  );
  await page.goto("/");
  page.once("dialog", (dialog) => void dialog.accept());
  await items(page).filter({ hasText: "지워지면 안 되는 것" }).getByRole("button", { name: "삭제" }).click();
  await expect.poll(() => captured).toBeDefined();
  expect(captured!.postDataBuffer()!.toString("utf8")).toContain(id);

  const response = await replayAsCarol(browser, captured!, captured!.postDataBuffer()!);
  expect(response.status).toBe(307);
  expect(response.location).toBe("/pending");

  const { data, error } = await service.from("bookmarks").select("id, user_id").eq("id", id);
  expect(error).toBeNull();
  expect(data).toEqual([{ id, user_id: SEED_USERS.alice.id }]);
});
