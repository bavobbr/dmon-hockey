import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { buildTeamRows, type TwizzitTeam } from "./rows.ts";

const TRAINER = 242098;
const COACH = 242093;
const teams: TwizzitTeam[] = [
  {
    id: 1,
    name: "U14G1",
    "short-name": "U14",
    season: { name: "2026-2027" },
    image: "https://static.test/1.png",
  },
  { id: 2, name: "Dames 1" },
];
const contacts: Record<string, unknown> = {
  "/group-contacts?group-ids[]=1": [
    { groupId: 1, contactId: 10, contactFunctionId: COACH },
    { groupId: 1, contactId: 11, contactFunctionId: COACH },
    { groupId: 1, contactId: 12, contactFunctionId: TRAINER },
    { groupId: 1, contactId: 13, contactFunctionId: 999 },
  ],
  "/group-contacts?group-ids[]=2": [
    { groupId: 2, contactId: 10, contactFunctionId: COACH },
  ],
  "/contacts?contact-ids[]=10": [{ name: "Coach Een" }],
  "/contacts?contact-ids[]=11": [{ name: "Coach Twee" }],
  "/contacts?contact-ids[]=12": [{ name: "Trainer Een" }],
};
const source = (failOn?: string) => {
  const calls: string[] = [];
  const getJson = (path: string): Promise<unknown> => {
    calls.push(path);
    return path === failOn || !(path in contacts)
      ? Promise.reject(new Error(`Twizzit request failed: ${path}`))
      : Promise.resolve(contacts[path]);
  };
  return { calls, getJson };
};

Deno.test(
  "builds complete rows with coach and trainer names, without raw data",
  async () => {
    assertEquals(await buildTeamRows(teams, source().getJson), [
      {
        twizzit_id: 1,
        name: "U14G1",
        description: "Short name: U14",
        age_group: "U14",
        season: "2026-2027",
        image_url: "https://static.test/1.png",
        active: true,
        team_manager: "Trainer Een",
        coach: "Coach Een, Coach Twee",
      },
      {
        twizzit_id: 2,
        name: "Dames 1",
        description: null,
        age_group: null,
        season: null,
        image_url: null,
        active: true,
        team_manager: null,
        coach: "Coach Een",
      },
    ]);
  },
);
Deno.test(
  "looks up each contact only once, to save Twizzit quota",
  async () => {
    const s = source();
    await buildTeamRows(teams, s.getJson);
    assertEquals(
      s.calls.filter((c) => c === "/contacts?contact-ids[]=10").length,
      1,
    );
  },
);
Deno.test("an empty team list is an error", async () => {
  await assertRejects(
    () => buildTeamRows([], source().getJson),
    Error,
    "No teams returned",
  );
});
Deno.test(
  "a failed request for the second team fails the whole build",
  async () => {
    await assertRejects(
      () =>
        buildTeamRows(teams, source("/group-contacts?group-ids[]=2").getJson),
      Error,
      "Twizzit request failed",
    );
  },
);
Deno.test("a failed contact lookup fails the whole build", async () => {
  await assertRejects(
    () => buildTeamRows(teams, source("/contacts?contact-ids[]=12").getJson),
    Error,
    "Twizzit request failed",
  );
});
Deno.test(
  "an answer that is not a list fails the build instead of erasing names",
  async () => {
    for (const broken of [
      "/group-contacts?group-ids[]=2",
      "/contacts?contact-ids[]=12",
    ]) {
      const { getJson } = source();
      await assertRejects(
        () =>
          buildTeamRows(teams, (path) =>
            path === broken
              ? Promise.resolve({ error: "quota" })
              : getJson(path),
          ),
        Error,
        "Unexpected answer",
      );
    }
  },
);
