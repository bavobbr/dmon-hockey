import type { Page, Route } from "@playwright/test";

const user = {
  id: "00000000-0000-0000-0000-00000000000a",
  aud: "authenticated",
  role: "authenticated",
  email: "admin@example.test",
};

/**
 * Log in without an account. All of Supabase is mocked, so nothing is read or
 * written. `onRest` may answer a database request first by returning true.
 */
export async function logIn(
  page: Page,
  options: {
    role?: string;
    onRole?: (route: Route) => Promise<void>;
    onRest?: (route: Route, path: string) => Promise<boolean>;
  } = {},
) {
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
  await page.route("**/functions/v1/**", (route) =>
    route.fulfill({ json: {} }),
  );
  await page.route("**/rest/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/user_roles")) {
      if (options.onRole) return options.onRole(route);
      return route.fulfill({ json: { role: options.role ?? "admin" } });
    }
    if (await options.onRest?.(route, path)) return;
    return route.fulfill({ json: [] });
  });
}
