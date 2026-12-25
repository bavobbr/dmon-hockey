// Applied to every server response in src/server.ts.

// Enforced now: rules that cannot break a page. frame-ancestors replaces
// X-Frame-Options, which cannot make an exception for the Lovable editor.
const ENFORCED_CSP = [
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'self' https://lovable.dev https://*.lovable.dev",
].join("; ");

// Only reported in the browser console until it has proved complete on the live
// site; then merge it into ENFORCED_CSP. A new embed or service needs its origin here.
const SUPABASE = "rtvcsywkkcgakfzsuxgz.supabase.co";
const REPORT_ONLY_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "worker-src blob:",
  `connect-src 'self' https://${SUPABASE} wss://${SUPABASE} https://*.mapbox.com`,
  "frame-src https://www.youtube.com https://youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://app.twizzit.com https://static.twizzit.com https://www.slideshare.net",
].join("; ");

export function withSecurityHeaders(response: Response): Response {
  // Copy: headers of redirects and fetched responses are read-only.
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  if (headers.get("content-type")?.includes("text/html")) {
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    headers.set("Content-Security-Policy", ENFORCED_CSP);
    headers.set("Content-Security-Policy-Report-Only", REPORT_ONLY_CSP);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
