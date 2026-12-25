import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authorize, defaultAuthDeps } from "../_shared/auth.ts";
import { buildTeamRows, type TwizzitTeam } from "./rows.ts";
import { chooseSeason, type TwizzitSeason } from "./seasons.ts";

const log = (msg: string, obj?: Record<string, unknown>): void =>
  console.log(
    JSON.stringify({
      level: "info",
      msg,
      ...(obj ? { data: obj } : {}),
    })
  );

const err = (msg: string, e?: unknown): void =>
  console.error(
    JSON.stringify({
      level: "error",
      msg,
      error:
        e instanceof Error
          ? { message: e.message, stack: e.stack }
          : e,
    })
  );

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

if (!supabaseUrl || !supabaseKey) {
  console.error(
    "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables"
  );
}

const supabase = createClient(supabaseUrl ?? "", supabaseKey ?? "");

const twizzitUsername = Deno.env.get("TWIZZIT_USERNAME");
const twizzitPassword = Deno.env.get("TWIZZIT_PASSWORD");
const twizzitOrgId = Deno.env.get("TWIZZIT_ORG_ID");

if (!twizzitUsername || !twizzitPassword || !twizzitOrgId) {
  console.error("Missing Twizzit environment variables");
}

const TWIZZIT_API_BASE = "https://app.twizzit.com/v2/api";

const envSeasonId = Deno.env.get("TWIZZIT_SEASON_ID");

serve(async (req) => {
  const rid = crypto.randomUUID();
  const t0 = performance.now();

  log("invoke.start", {
    rid,
    method: req.method,
    url: new URL(req.url).pathname,
    env_check: {
      has_SUPABASE_URL: !!supabaseUrl,
      has_SUPABASE_SERVICE_ROLE_KEY: !!supabaseKey,
      has_TWIZZIT_USERNAME: !!twizzitUsername,
      has_TWIZZIT_PASSWORD: !!twizzitPassword,
      has_TWIZZIT_ORG_ID: !!twizzitOrgId,
    },
  });

  if (req.method === "OPTIONS") {
    log("invoke.cors_preflight", { rid });
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const auth = await authorize(req, defaultAuthDeps(supabase));
    if (!auth.ok) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: auth.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const requestUrl = new URL(req.url);

    if (!twizzitUsername || !twizzitPassword || !twizzitOrgId) {
      throw new Error("Missing Twizzit configuration");
    }

    // AUTHENTICATE
    const authUrl = `${TWIZZIT_API_BASE}/authenticate`;
    log("auth.request", { rid, url: authUrl });

    const authRes = await fetch(authUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        username: twizzitUsername,
        password: twizzitPassword,
      }).toString(),
    });

    log("auth.response", {
      rid,
      status: authRes.status,
      ok: authRes.ok,
      headers: {
        "x-ratelimit-remaining": authRes.headers.get("x-ratelimit-remaining"),
        "x-ratelimit-limit": authRes.headers.get("x-ratelimit-limit"),
      },
    });

    if (!authRes.ok) {
      const bodyPreview = await authRes.text().catch(() => "<unreadable>");
      err("auth.failed", {
        rid,
        status: authRes.status,
        bodyPreview: bodyPreview?.slice(0, 500),
      });
      throw new Error(`Authentication failed: ${authRes.status}`);
    }

    const { token } = await authRes.json();
    log("auth.token_parsed", { rid, hasToken: !!token });

    if (!token) {
      throw new Error("No authentication token returned");
    }

    const getJson = async (path: string): Promise<unknown> => {
      const res = await fetch(
        `${TWIZZIT_API_BASE}${path}${path.includes("?") ? "&" : "?"}organization-ids[]=${twizzitOrgId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      log("twizzit.response", { rid, path, status: res.status });
      if (!res.ok) throw new Error(`Twizzit request failed: ${res.status}`);
      return res.json();
    };

    const getSeasons = async (): Promise<TwizzitSeason[]> => {
      const data = await getJson("/seasons");
      const list = Array.isArray(data)
        ? data
        : (data as { seasons?: unknown } | null)?.seasons;
      if (!Array.isArray(list)) throw new Error("Unexpected answer from Twizzit: /seasons");
      return list.filter((s) => typeof s?.id === "number");
    };

    if (requestUrl.searchParams.get("seasons") === "1") {
      return new Response(
        JSON.stringify({ success: true, seasons: await getSeasons() }, null, 2),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const seasonResolution = await chooseSeason({
      requested: requestUrl.searchParams.get("season-id"),
      pinned: envSeasonId,
      orgId: String(twizzitOrgId),
      getSeasons,
    });
    log("season.resolved", { rid, ...seasonResolution });

    // FETCH TEAMS
    const teamsUrl = `${TWIZZIT_API_BASE}/groups?organization-ids[]=${twizzitOrgId}&season-id=${seasonResolution.seasonId}&group-type=1&limit=100&page=1`;

    log("teams.request", { rid, url: teamsUrl });

    const teamsRes = await fetch(teamsUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });

    log("teams.response", {
      rid,
      status: teamsRes.status,
      ok: teamsRes.ok,
      headers: {
        "x-ratelimit-remaining": teamsRes.headers.get("x-ratelimit-remaining"),
        "x-ratelimit-limit": teamsRes.headers.get("x-ratelimit-limit"),
      },
    });

    if (!teamsRes.ok) {
      const bodyPreview = await teamsRes.text().catch(() => "<unreadable>");
      err("teams.failed", {
        rid,
        status: teamsRes.status,
        bodyPreview: bodyPreview?.slice(0, 1000),
      });
      throw new Error(`Failed to fetch teams: ${teamsRes.status}`);
    }

    const teamsData = await teamsRes.json();
    const teams: TwizzitTeam[] = Array.isArray(teamsData)
      ? teamsData
      : teamsData.teams || [];

    log("teams.parsed", {
      rid,
      count: teams.length,
      sample_ids: teams.slice(0, 5).map((t) => t?.id ?? null),
    });

    const rows = await buildTeamRows(teams, getJson);
    log("rows.mapped", { rid, count: rows.length });

    // One transaction: either every team is replaced or nothing changes.
    const { error: replaceError } = await supabase.rpc("replace_teams", {
      _rows: rows,
    });
    if (replaceError) {
      err("db.replace.error", { rid, code: replaceError.code, message: replaceError.message });
      throw new Error("Could not store the teams");
    }

    const t1 = performance.now();
    log("invoke.success", { rid, ms: Math.round(t1 - t0) });

    return new Response(
      JSON.stringify({
        success: true,
        count: rows.length,
        season: seasonResolution,
        message: `Successfully synced ${rows.length} teams (season ${
          seasonResolution.seasonName ?? seasonResolution.seasonId
        })`,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    err("invoke.error", {
      rid,
      error: error instanceof Error ? error.message : String(error),
    });
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } finally {
    const t2 = performance.now();
    log("invoke.end", { rid, ms: Math.round(t2 - t0) });
  }
});
