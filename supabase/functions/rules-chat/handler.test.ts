import { assertEquals, assertNotEquals } from "jsr:@std/assert@1";
import { type ChatDeps, handleChat, hashVisitor } from "./handler.ts";

const apiAnswer = {
  answer: "Twee minuten.",
  variant: "outdoor",
  standalone_query: "intern",
  language: "nl",
  source_docs: [
    {
      page_content: "lange tekst",
      metadata: { source_file: "regels.pdf", page: 3 },
    },
    { page_content: "x", metadata: {} },
  ],
};
const setup = (over: Partial<ChatDeps> = {}) => {
  const limits: unknown[][] = [];
  const bodies: {
    query: string;
    history: { role: string; content: string }[];
    country: string;
  }[] = [];
  const deps: ChatDeps = {
    visitorId: () => Promise.resolve("v1"),
    consume: (...args) => (limits.push(args), Promise.resolve(true)),
    callApi: (body) => (
      bodies.push(body),
      Promise.resolve(Response.json(apiAnswer))
    ),
    ...over,
  };
  const post = (body: unknown) =>
    handleChat(
      new Request("https://example.test/rules-chat", {
        method: "POST",
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      deps,
    );
  return { limits, bodies, post, deps };
};
const status = async (res: Promise<Response>) => {
  const r = await res;
  await r.body?.cancel();
  return r.status;
};

Deno.test(
  "asks the API for Belgium and returns only what the page shows",
  async () => {
    const { post, bodies } = setup();
    const res = await post({
      query: "  Groene kaart? ",
      history: [{ role: "user", content: "hoi", extra: 1 }],
      country: "NLD",
    });
    assertEquals(res.status, 200);
    assertEquals(bodies, [
      {
        query: "Groene kaart?",
        history: [{ role: "user", content: "hoi" }],
        country: "BEL",
      },
    ]);
    assertEquals(await res.json(), {
      answer: "Twee minuten.",
      variant: "outdoor",
      source_docs: [{ metadata: { source_file: "regels.pdf" } }],
    });
  },
);
Deno.test("history is optional", async () => {
  assertEquals(await status(setup().post({ query: "x" })), 200);
});
Deno.test(
  "rejects empty, too long and malformed questions without using the limit",
  async () => {
    const { post, limits, bodies } = setup();
    for (const body of [
      {},
      { query: "" },
      { query: "   " },
      { query: 5 },
      { query: "a".repeat(501) },
      "geen json",
      "null",
    ]) {
      assertEquals(await status(post(body)), 400);
    }
    assertEquals([limits.length, bodies.length], [0, 0]);
    assertEquals(await status(post({ query: "a".repeat(500) })), 200);
  },
);
Deno.test("rejects malformed history", async () => {
  const { post } = setup();
  for (const history of [
    "x",
    [{ role: "system", content: "x" }],
    [{ role: "user" }],
    [null],
  ]) {
    assertEquals(await status(post({ query: "x", history })), 400);
  }
});
Deno.test("keeps only the last 10 messages", async () => {
  const { post, bodies } = setup();
  await status(
    post({
      query: "x",
      history: Array.from({ length: 14 }, (_, i) => ({
        role: i % 2 ? "assistant" : "user",
        content: `m${i}`,
      })),
    }),
  );
  assertEquals(
    bodies[0].history.map((m) => m.content),
    ["m4", "m5", "m6", "m7", "m8", "m9", "m10", "m11", "m12", "m13"],
  );
});
Deno.test(
  "shortens a very long earlier answer instead of failing",
  async () => {
    const { post, bodies } = setup();
    assertEquals(
      await status(
        post({
          query: "x",
          history: [{ role: "assistant", content: "a".repeat(9000) }],
        }),
      ),
      200,
    );
    assertEquals(bodies[0].history[0].content.length, 4000);
  },
);
Deno.test("limits per visitor and in total", async () => {
  const { post, limits } = setup();
  await status(post({ query: "x" }));
  assertEquals(limits, [
    ["rules-chat:v1", 20, 600],
    ["rules-chat:total", 500, 86400],
  ]);
});
Deno.test(
  "a blocked visitor gets 429, costs no API call and does not use up the total",
  async () => {
    const seen: string[] = [];
    const { post, bodies } = setup({
      consume: (key) => (seen.push(key), Promise.resolve(false)),
    });
    const res = await post({ query: "x" });
    assertEquals(
      [res.status, await res.json()],
      [429, { error: "rate_limited" }],
    );
    assertEquals([seen, bodies.length], [["rules-chat:v1"], 0]);
  },
);
Deno.test("a reached daily total is reported as such", async () => {
  const { post, bodies } = setup({
    consume: (key) => Promise.resolve(key !== "rules-chat:total"),
  });
  const res = await post({ query: "x" });
  assertEquals([res.status, await res.json()], [429, { error: "daily_limit" }]);
  assertEquals(bodies.length, 0);
});
Deno.test("API and limiter failures give 502 without details", async () => {
  for (const over of [
    {
      callApi: () =>
        Promise.resolve(new Response("geheim detail", { status: 500 })),
    },
    { callApi: () => Promise.reject(new Error("geheim detail")) },
    { consume: () => Promise.reject(new Error("geheim detail")) },
  ]) {
    const res = await setup(over).post({ query: "x" });
    assertEquals(res.status, 502);
    assertEquals((await res.text()).includes("geheim"), false);
  }
});
Deno.test("only POST is accepted, and browsers may ask first", async () => {
  const { deps } = setup();
  const send = (method: string) =>
    status(handleChat(new Request("https://example.test/", { method }), deps));
  assertEquals([await send("GET"), await send("OPTIONS")], [405, 200]);
});
Deno.test(
  "the visitor id is stable but does not contain the address",
  async () => {
    const id = await hashVisitor("203.0.113.7", "key");
    assertEquals(id, await hashVisitor("203.0.113.7", "key"));
    assertNotEquals(id, await hashVisitor("203.0.113.8", "key"));
    assertNotEquals(id, await hashVisitor("203.0.113.7", "other"));
    assertEquals(id.includes("203.0.113"), false);
  },
);
Deno.test(
  "an API answer without text is an error, so it cannot block the conversation",
  async () => {
    for (const answer of [undefined, null, "", 5]) {
      const { post } = setup({
        callApi: () => Promise.resolve(Response.json({ ...apiAnswer, answer })),
      });
      assertEquals(await status(post({ query: "x" })), 502);
    }
  },
);
