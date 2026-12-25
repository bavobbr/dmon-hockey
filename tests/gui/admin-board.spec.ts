import { test, expect } from "@playwright/test";

// Everything Supabase is mocked: no account needed, nothing is read or written.
const user = {
  id: "00000000-0000-0000-0000-00000000000a",
  aud: "authenticated",
  role: "authenticated",
  email: "admin@example.test",
};
const member = {
  id: "10000000-0000-0000-0000-000000000001",
  name: "Test Voorzitter",
  position: "Voorzitter",
  bio: null,
  photo_url: null,
  email: "voorzitter@example.test",
  phone: "0400 00 00 00",
  order_index: 1,
  active: true,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

test.use({ actionTimeout: 8000 });

test("an admin still sees and saves contact details of a board member", async ({
  page,
}) => {
  const writes: { method: string; body: Record<string, unknown> }[] = [];
  const directReads: string[] = [];
  const session = {
    access_token: "e30.e30.e30",
    refresh_token: "r",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  };
  await page.addInitScript(
    (s) => localStorage.setItem("sb-rtvcsywkkcgakfzsuxgz-auth-token", s),
    JSON.stringify(session),
  );
  await page.route("**/auth/v1/**", (route) => route.fulfill({ json: user }));
  await page.route("**/rest/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const single = request.headers()["accept"]?.includes("vnd.pgrst.object");
    if (url.pathname.endsWith("/user_roles"))
      return route.fulfill({ json: { role: "admin" } });
    if (url.pathname.endsWith("/rpc/admin_list_board_members"))
      return route.fulfill({ json: single ? member : [member] });
    if (url.pathname.endsWith("/board_members")) {
      if (request.method() === "GET") directReads.push(request.url());
      else if (request.method() !== "HEAD" && request.method() !== "OPTIONS")
        writes.push({ method: request.method(), body: request.postDataJSON() });
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ json: [] });
  });

  // Enter through the home page: loading an /admin URL directly redirects before the role is known.
  await page.goto("/");
  await page.locator('a[href="/admin"]').first().click();
  await page.locator('a[href="/admin/board-members"]').first().click();
  await expect(page.getByText(member.email)).toBeVisible();

  await page
    .locator(`a[href="/admin/board-members/edit/${member.id}"]`)
    .click();
  await expect(page.locator("#email")).toHaveValue(member.email);
  await expect(page.locator("#phone")).toHaveValue(member.phone);
  await page.locator("#phone").fill("0400 11 11 11");
  await page.locator("form button[type=submit]").click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    method: "PATCH",
    body: { email: member.email, phone: "0400 11 11 11" },
  });
  expect(directReads).toEqual([]);
});
