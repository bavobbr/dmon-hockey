import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { readEvents } from "./events.ts";

Deno.test("a refused request is an error, not an empty calendar", async () => {
  for (const status of [401, 429, 500]) {
    await assertRejects(
      () => readEvents(new Response("[]", { status })),
      Error,
      `Twizzit request failed: ${status}`,
    );
  }
});
Deno.test("reads both shapes Twizzit uses, and allows no events", async () => {
  assertEquals(await readEvents(Response.json([{ id: 1 }])), [{ id: 1 }]);
  assertEquals(await readEvents(Response.json({ events: [{ id: 2 }] })), [
    { id: 2 },
  ]);
  assertEquals(await readEvents(Response.json([])), []);
});
