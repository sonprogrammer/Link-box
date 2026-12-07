// 상태별 분기 (ARCH §5, UI_DESIGN §3, §4.2, §4.3)
import { expect, test } from "@playwright/test";
import { signInBrowser } from "../helpers/e2e";
import { SEED_USERS } from "../helpers/seed";

// 시드 사용자의 상태(alice approved, carol pending, dave revoked)는 supabase/seed.sql이 만든다 (DATA_MODEL §6).

test("[FR-1] 로그인하지 않으면 /에서 /login으로 간다", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL("/login");
});

test("[FR-1] 로그인하지 않으면 /pending에서도 /login으로 간다", async ({ page }) => {
  await page.goto("/pending");
  await expect(page).toHaveURL("/login");
});

test("[FR-7] carol(pending)은 /에서 승인 대기 화면으로 간다", async ({ page, context }) => {
  await signInBrowser(context, "carol");
  await page.goto("/");
  await expect(page).toHaveURL("/pending");
  await expect(page.getByRole("heading", { name: "승인을 기다리고 있습니다" })).toBeVisible();
  await expect(page.getByText(SEED_USERS.carol.email)).toBeVisible();
});

test("[FR-7] carol(pending)은 /admin을 직접 입력해도 승인 대기 화면으로 간다", async ({ page, context }) => {
  await signInBrowser(context, "carol");
  await page.goto("/admin");
  await expect(page).toHaveURL("/pending");
});

test("[FR-7] carol(pending)이 /login에 오면 승인 대기 화면으로 간다", async ({ page, context }) => {
  await signInBrowser(context, "carol");
  await page.goto("/login");
  await expect(page).toHaveURL("/pending");
});

test("[FR-7] carol(pending)은 /denied에 와도 승인 대기 화면으로 간다", async ({ page, context }) => {
  await signInBrowser(context, "carol");
  await page.goto("/denied");
  await expect(page).toHaveURL("/pending");
});

test("[FR-7] dave(revoked)는 /에서 접근 거부 화면으로 간다", async ({ page, context }) => {
  await signInBrowser(context, "dave");
  await page.goto("/");
  await expect(page).toHaveURL("/denied");
  await expect(page.getByRole("heading", { name: "접근할 수 없습니다" })).toBeVisible();
  await expect(page.getByText(SEED_USERS.dave.email)).toBeVisible();
});

test("[FR-7] dave(revoked)는 /pending에 와도 접근 거부 화면으로 간다", async ({ page, context }) => {
  await signInBrowser(context, "dave");
  await page.goto("/pending");
  await expect(page).toHaveURL("/denied");
});

test("[FR-7] alice(approved)가 /pending에 오면 /로 간다", async ({ page, context }) => {
  await signInBrowser(context, "alice");
  await page.goto("/pending");
  await expect(page).toHaveURL("/");
});
