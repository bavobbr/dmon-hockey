import { test, expect } from "./fixtures/read-only-supabase";
import { mockEdgeFunctions } from "./fixtures/edge-functions";

const paths = [
  "/",
  "/club/veld",
  "/club/teams",
  "/club/bestuur",
  "/nieuws",
  "/events",
  "/auth",
  "/lidmaatschap/registratie",
  "/sportief/regels/u10-u12",
  "/sportief/regels/u14-plus",
  "/sportief/hoe-te-spelen",
];

for (const path of paths) {
  test(`${path} stays within the content security policy`, async ({ page }) => {
    await mockEdgeFunctions(page);
    const violations: string[] = [];
    await page.exposeFunction("reportViolation", (v: string) =>
      violations.push(v),
    );
    await page.addInitScript(() =>
      document.addEventListener("securitypolicyviolation", (e) =>
        (
          window as unknown as { reportViolation(v: string): void }
        ).reportViolation(`${e.effectiveDirective} ${e.blockedURI}`),
      ),
    );
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"]).toContain(
      "frame-ancestors 'self'",
    );
    expect(
      response?.headers()["content-security-policy-report-only"],
    ).toContain("default-src 'self'");
    await page.evaluate(() =>
      document
        .querySelectorAll("iframe, img")
        .forEach((el) => el.scrollIntoView()),
    );
    await page.waitForTimeout(2000);
    expect([...new Set(violations)]).toEqual([]);
  });
}
