import { test, expect } from "@playwright/test";
import { logIn } from "./fixtures/staff";

const slowly =
  (json: unknown, status = 200) =>
  async (route: import("@playwright/test").Route) => {
    await new Promise((done) => setTimeout(done, 1000));
    await route.fulfill({ status, json });
  };

test.use({ actionTimeout: 8000 });

for (const role of ["admin", "moderator"]) {
  test(`a ${role} can open an admin page directly`, async ({ page }) => {
    await logIn(page, { onRole: slowly({ role }) });
    await page.goto("/admin/announcements/new");
    await expect(page.locator("form")).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/announcements\/new$/);
  });
}

test("staff go to the dashboard after logging in", async ({ page }) => {
  await logIn(page, { onRole: slowly({ role: "moderator" }) });
  await page.goto("/auth");
  await expect(page).toHaveURL(/\/admin$/);
});

test("a member, or someone whose role cannot be read, is sent home", async ({
  browser,
}) => {
  for (const onRole of [
    slowly({ role: "member" }),
    slowly({ code: "PGRST116", message: "no rows" }, 406),
  ]) {
    const page = await browser.newPage();
    await logIn(page, { onRole });
    await page.goto("/admin/announcements/new");
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$|localhost:\d+\/$/);
    await page.close();
  }
});

test("returning to the tab does not discard a half-written form", async ({
  page,
}) => {
  await logIn(page);
  await page.goto("/admin/announcements/new");
  const title = page.locator("form input").first();
  await title.fill("Half geschreven");
  await page.route("**/rest/v1/user_roles**", slowly({ role: "admin" }));
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
  );
  await page.waitForTimeout(1500);
  await expect(title).toHaveValue("Half geschreven");
});
