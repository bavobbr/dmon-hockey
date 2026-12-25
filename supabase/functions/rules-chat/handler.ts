export type ChatMessage = { role: "user" | "assistant"; content: string };

export type ChatDeps = {
  visitorId(req: Request): Promise<string>;
  consume(key: string, max: number, windowSeconds: number): Promise<boolean>;
  callApi(body: {
    query: string;
    history: ChatMessage[];
    country: "BEL";
  }): Promise<Response>;
};

const MAX_QUERY = 500;
const MAX_HISTORY = 10;
const MAX_MESSAGE = 4000;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function parse(
  body: unknown,
): { query: string; history: ChatMessage[] } | null {
  const { query, history = [] } = (body ?? {}) as {
    query?: unknown;
    history?: unknown;
  };
  if (typeof query !== "string" || !query.trim() || query.length > MAX_QUERY)
    return null;
  if (!Array.isArray(history)) return null;

  const messages: ChatMessage[] = [];
  for (const message of history.slice(-MAX_HISTORY)) {
    const { role, content } = (message ?? {}) as {
      role?: unknown;
      content?: unknown;
    };
    if (
      (role !== "user" && role !== "assistant") ||
      typeof content !== "string"
    )
      return null;
    messages.push({ role, content: content.slice(0, MAX_MESSAGE) });
  }
  return { query: query.trim(), history: messages };
}

/** Hash the address so the limiter never stores it. */
export async function hashVisitor(
  address: string,
  secret: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(address)),
  );
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

export async function handleChat(
  req: Request,
  deps: ChatDeps,
): Promise<Response> {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const question = parse(await req.json().catch(() => null));
  if (!question) return json(400, { error: "invalid_question" });

  try {
    // The daily total also covers visitors who fake their address. It is counted
    // last, so one blocked visitor cannot use it up for everyone.
    const allowed =
      (await deps.consume(
        `rules-chat:${await deps.visitorId(req)}`,
        20,
        600,
      )) && (await deps.consume("rules-chat:total", 500, 86400));
    if (!allowed) return json(429, { error: "rate_limited" });

    const res = await deps.callApi({ ...question, country: "BEL" });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`Rules API answered ${res.status}`);
    }
    const data = await res.json();
    if (typeof data.answer !== "string" || !data.answer.trim()) {
      throw new Error("Rules API returned no answer");
    }
    const docs: { metadata?: { source_file?: unknown } }[] = Array.isArray(
      data.source_docs,
    )
      ? data.source_docs
      : [];
    return json(200, {
      answer: data.answer,
      variant: data.variant,
      source_docs: docs
        .map((doc) => doc?.metadata?.source_file)
        .filter((name) => typeof name === "string")
        .map((source_file) => ({ metadata: { source_file } })),
    });
  } catch (error) {
    console.error(
      "rules-chat failed:",
      error instanceof Error ? error.message : error,
    );
    return json(502, { error: "rules_api_unavailable" });
  }
}
