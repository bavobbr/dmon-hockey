import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { chooseSeason, type TwizzitSeason } from "./seasons.ts";

const seasons: TwizzitSeason[] = [
  {
    id: 1,
    name: "2025-2026",
    "start-date": "2025-07-01",
    "end-date": "2026-06-30",
    "current-organizations": [],
  },
  {
    id: 2,
    name: "2026-2027",
    "start-date": "2026-07-01",
    "end-date": "2027-06-30",
    "current-organizations": ["77"],
  },
];
const now = Date.parse("2026-12-25");
const choose = (over: Partial<Parameters<typeof chooseSeason>[0]> = {}) =>
  chooseSeason({
    requested: null,
    orgId: "77",
    now,
    getSeasons: () => Promise.resolve(seasons),
    ...over,
  });
const failing = () => Promise.reject(new Error("Twizzit request failed: 429"));

Deno.test(
  "a failed season request is an error, never an old season",
  async () => {
    await assertRejects(() => choose({ getSeasons: failing }), Error, "429");
  },
);
Deno.test("no seasons at all is an error", async () => {
  await assertRejects(
    () => choose({ getSeasons: () => Promise.resolve([]) }),
    Error,
    "season",
  );
});
Deno.test("uses the season linked to the club", async () => {
  assertEquals((await choose()).seasonId, 2);
});
Deno.test("otherwise uses the season that contains today", async () => {
  assertEquals((await choose({ orgId: "other" })).seasonId, 2);
  assertEquals(
    (await choose({ orgId: "other", now: Date.parse("2026-01-10") })).seasonId,
    1,
  );
});
Deno.test(
  "an explicit season wins and works without the season list",
  async () => {
    assertEquals((await choose({ requested: "1" })).seasonId, 1);
    assertEquals(
      (await choose({ requested: "1", getSeasons: failing })).seasonId,
      1,
    );
    assertEquals(
      (await choose({ pinned: "5", getSeasons: failing })).seasonId,
      5,
    );
  },
);
