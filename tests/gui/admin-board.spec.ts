import { test, expect } from "@playwright/test";
import { logIn } from "./fixtures/staff";

// Everything Supabase is mocked: no account needed, nothing is read or written.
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
  await logIn(page, {
    onRest: async (route, path) => {
      const request = route.request();
      const single = request.headers()["accept"]?.includes("vnd.pgrst.object");
      if (path.endsWith("/rpc/admin_list_board_members")) {
        await route.fulfill({ json: single ? member : [member] });
        return true;
      }
      if (!path.endsWith("/board_members")) return false;
      if (request.method() === "GET") directReads.push(request.url());
      else if (request.method() !== "HEAD" && request.method() !== "OPTIONS")
        writes.push({ method: request.method(), body: request.postDataJSON() });
      await route.fulfill({ status: 204, body: "" });
      return true;
    },
  });

  await page.goto("/admin/board-members");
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
