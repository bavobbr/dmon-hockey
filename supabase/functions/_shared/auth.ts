import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

// verify_jwt is not enough to protect a function: the public anon key passes it.
// Admin functions therefore decide for themselves who may run them.

export type AuthDeps = {
  cronSecret: string | undefined;
  getUserId(token: string): Promise<string | null>;
  getRole(userId: string): Promise<string | null>;
};

export type AuthResult =
  { ok: true; via: "cron" | "staff" } | { ok: false; status: 401 | 403 };

const STAFF_ROLES = ["admin", "moderator"];

const sha256 = async (value: string): Promise<Uint8Array> =>
  new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );

// Comparing digests keeps the time independent of where the values differ.
async function secretsMatch(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

export async function authorize(
  req: Request,
  deps: AuthDeps,
): Promise<AuthResult> {
  const givenSecret = req.headers.get("x-cron-secret");
  if (
    givenSecret &&
    deps.cronSecret &&
    (await secretsMatch(givenSecret, deps.cronSecret))
  ) {
    return { ok: true, via: "cron" };
  }

  const token = req.headers
    .get("authorization")
    ?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const userId = token ? await deps.getUserId(token) : null;
  if (!userId) return { ok: false, status: 401 };

  const role = await deps.getRole(userId);
  return role && STAFF_ROLES.includes(role)
    ? { ok: true, via: "staff" }
    : { ok: false, status: 403 };
}

// `admin` must be a service-role client: it reads other users' roles.
export function defaultAuthDeps(admin: SupabaseClient): AuthDeps {
  return {
    cronSecret: Deno.env.get("CRON_SECRET"),
    async getUserId(token) {
      const { data, error } = await admin.auth.getUser(token);
      return error ? null : (data.user?.id ?? null);
    },
    async getRole(userId) {
      const { data, error } = await admin
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return data?.role ?? null;
    },
  };
}
