import { expect, test } from "@playwright/test";

test("첫 페이지가 열린다", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
});
