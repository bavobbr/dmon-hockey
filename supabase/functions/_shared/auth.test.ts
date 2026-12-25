import { assertEquals } from "jsr:@std/assert@1";
import { authorize, type AuthDeps } from "./auth.ts";

const roles: Record<string, string> = {
  "u-admin": "admin",
  "u-mod": "moderator",
  "u-member": "member",
};
const users: Record<string, string> = {
  "t-admin": "u-admin",
  "t-mod": "u-mod",
  "t-member": "u-member",
  "t-norole": "u-norole",
};
const deps = (cronSecret: string | undefined = "s3cret"): AuthDeps => ({
  cronSecret,
  getUserId: (token) => Promise.resolve(users[token] ?? null),
  getRole: (userId) => Promise.resolve(roles[userId] ?? null),
});
const run = (headers: Record<string, string>, d = deps()) =>
  authorize(
    new Request("https://example.test/fn", { method: "POST", headers }),
    d,
  );

Deno.test("no credentials is 401", async () => {
  assertEquals(await run({}), { ok: false, status: 401 });
});
Deno.test("anon key or invalid token is 401", async () => {
  assertEquals(await run({ Authorization: "Bearer junk" }), {
    ok: false,
    status: 401,
  });
});
Deno.test("empty bearer token is 401", async () => {
  assertEquals(await run({ Authorization: "Bearer " }), {
    ok: false,
    status: 401,
  });
});
Deno.test("ordinary member is 403", async () => {
  assertEquals(await run({ Authorization: "Bearer t-member" }), {
    ok: false,
    status: 403,
  });
});
Deno.test("user without a role is 403", async () => {
  assertEquals(await run({ Authorization: "Bearer t-norole" }), {
    ok: false,
    status: 403,
  });
});
Deno.test("moderator and admin are allowed", async () => {
  assertEquals(await run({ Authorization: "Bearer t-mod" }), {
    ok: true,
    via: "staff",
  });
  assertEquals(await run({ Authorization: "Bearer t-admin" }), {
    ok: true,
    via: "staff",
  });
});
Deno.test("right cron secret is allowed", async () => {
  assertEquals(await run({ "x-cron-secret": "s3cret" }), {
    ok: true,
    via: "cron",
  });
});
Deno.test("wrong cron secret is 401", async () => {
  assertEquals(await run({ "x-cron-secret": "nope" }), {
    ok: false,
    status: 401,
  });
});
Deno.test(
  "an unset or empty secret never matches an empty header",
  async () => {
    const unset: AuthDeps = { ...deps(), cronSecret: undefined };
    assertEquals(await run({ "x-cron-secret": "" }, unset), {
      ok: false,
      status: 401,
    });
    assertEquals(await run({ "x-cron-secret": "" }, deps("")), {
      ok: false,
      status: 401,
    });
  },
);
