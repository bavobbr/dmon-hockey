import { describe, expect, test } from "bun:test";
import { withSecurityHeaders } from "../src/lib/securityHeaders";

const html = (init: ResponseInit = {}) =>
  new Response("<p>hoi</p>", {
    ...init,
    headers: { "content-type": "text/html; charset=utf-8", ...init.headers },
  });

describe("beveiligingsheaders", () => {
  test("html krijgt alle headers en behoudt inhoud, status en eigen headers", async () => {
    const res = withSecurityHeaders(
      html({ status: 404, headers: { "x-eigen": "1" } }),
    );
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("<p>hoi</p>");
    expect(res.headers.get("x-eigen")).toBe("1");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(res.headers.get("permissions-policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
    expect(res.headers.get("content-security-policy")).toBe(
      "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'self' https://lovable.dev https://*.lovable.dev",
    );
    const report = res.headers.get("content-security-policy-report-only") ?? "";
    expect(report).toContain("default-src 'self'");
    expect(report).toContain("https://app.twizzit.com");
    // Zou de Lovable-editor blokkeren: deze header kan geen uitzondering maken.
    expect(res.headers.get("x-frame-options")).toBeNull();
  });
  test("andere bestanden krijgen enkel nosniff", () => {
    const res = withSecurityHeaders(Response.json({ ok: true }));
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(res.headers.get("content-security-policy-report-only")).toBeNull();
  });
  test("een redirect met vaste headers blijft werken", () => {
    const res = withSecurityHeaders(
      Response.redirect("https://www.dmon.be/club/veld", 307),
    );
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://www.dmon.be/club/veld");
  });
  test("een antwoord zonder inhoud blijft geldig", () => {
    expect(
      withSecurityHeaders(new Response(null, { status: 304 })).status,
    ).toBe(304);
  });
});
