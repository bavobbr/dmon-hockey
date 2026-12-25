import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleChat, hashVisitor } from "./handler.ts";

// Public on purpose: visitors ask questions without an account. The API key stays
// here, and the limits in handler.ts keep the costs bounded.

const env = (name: string): string => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
};

const apiUrl = env("RULES_API_URL");
const apiKey = env("RULES_API_KEY");
const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
const supabase = createClient(env("SUPABASE_URL"), serviceKey);

Deno.serve((req) =>
  handleChat(req, {
    visitorId: (r) =>
      hashVisitor(
        r.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown",
        serviceKey,
      ),
    async consume(key, max, windowSeconds) {
      const { data, error } = await supabase.rpc("consume_rate_limit", {
        _key: key,
        _max: max,
        _window_seconds: windowSeconds,
      });
      if (error) throw new Error(`Rate limit check failed: ${error.code}`);
      return data === true;
    },
    callApi: (body) =>
      fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      }),
  }),
);
