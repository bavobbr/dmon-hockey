import { test, expect, type Page } from "@playwright/test";
import { logIn } from "./fixtures/staff";

test.use({ actionTimeout: 8000 });

const openDashboard = async (page: Page) => {
  await logIn(page);
  await page.route("**/functions/v1/get-cron-status", (route) =>
    route.fulfill({
      json: {
        jobs: [
          {
            jobid: 1,
            jobname: "sync-twizzit-events-weekly",
            schedule: "0 6 * * 0",
            active: true,
          },
        ],
      },
    }),
  );
  page.on("dialog", (dialog) => dialog.accept());
};
const syncTeams = async (page: Page) => {
  await page.goto("/admin");
  await page.getByRole("button", { name: "Teams synchroniseren" }).click();
};
const unchanged =
  "Ploegen synchroniseren mislukt. De bestaande ploegen zijn niet gewijzigd.";
const unknown =
  "Geen antwoord van de synchronisatie. Kijk op de ploegenpagina of de ploegen zijn bijgewerkt voor je het opnieuw probeert.";

test("says teams are unchanged when the sync itself reports an error", async ({
  page,
}) => {
  await openDashboard(page);
  await page.route("**/functions/v1/sync-twizzit-teams", (route) =>
    route.fulfill({
      status: 500,
      json: { error: "Twizzit request failed: 429" },
    }),
  );
  await syncTeams(page);
  await expect(page.getByText(unchanged)).toBeVisible();
});

test("does not claim that teams are unchanged when the answer never came", async ({
  page,
}) => {
  await openDashboard(page);
  await page.route("**/functions/v1/sync-twizzit-teams", (route) =>
    route.abort(),
  );
  await syncTeams(page);
  await expect(page.getByText(unknown)).toBeVisible();
  await page.route("**/functions/v1/sync-twizzit-teams", (route) =>
    route.fulfill({ status: 504, body: "upstream timeout" }),
  );
  await syncTeams(page);
  await expect(page.getByText(unknown)).toBeVisible();
  await expect(page.getByText(unchanged)).toHaveCount(0);
});

test("shows how many events were synced", async ({ page }) => {
  await openDashboard(page);
  await page.route("**/functions/v1/sync-twizzit-events", (route) =>
    route.fulfill({ json: { success: true, count: 37 } }),
  );
  await page.goto("/admin");
  await page.getByRole("button", { name: "Nu uitvoeren" }).first().click();
  await expect(page.getByText("37 evenementen gesynchroniseerd")).toBeVisible();
});
