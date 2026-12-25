import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authorize, defaultAuthDeps } from "../_shared/auth.ts";

interface TwizzitTeam {
  id: number;
  name: string;
  "short-name"?: string;
  season?: { name?: string };
  image?: string;
}

interface GroupContact {
  groupId: number;
  contactId: number;
  contactFunctionId: number;
}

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
const TRAINER_FUNCTION_ID = 242098;
const COACH_FUNCTION_ID = 242093;

// Last-resort fallback (season 2025-2026) if Twizzit gives us nothing usable.
const FALLBACK_SEASON_ID = 51270;
const envSeasonId = Deno.env.get("TWIZZIT_SEASON_ID");

interface TwizzitSeason {
  id: number;
  name?: string;
  active?: boolean;
  "current-organizations"?: string[];
  organizations?: string[];
  "start-date"?: string;
  "end-date"?: string;
  startDate?: string;
  endDate?: string;
}

const extractAgeGroup = (teamName: string): string | null => {
  const ageGroupMatch = teamName.match(/U(\d+)/i);
  return ageGroupMatch ? `U${ageGroupMatch[1]}` : null;
};

const seasonStart = (s: TwizzitSeason): string | null =>
  s["start-date"] ?? s.startDate ?? null;
const seasonEnd = (s: TwizzitSeason): string | null =>
  s["end-date"] ?? s.endDate ?? null;

const fetchSeasons = async (
  token: string,
  rid: string
): Promise<TwizzitSeason[]> => {
  const url = `${TWIZZIT_API_BASE}/seasons?organization-ids[]=${twizzitOrgId}`;
  log("seasons.request", { rid, url });

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    log("seasons.response", { rid, status: res.status, ok: res.ok });

    if (!res.ok) {
      const preview = await res.text().catch(() => "<unreadable>");
      err("seasons.failed", {
        rid,
        status: res.status,
        bodyPreview: preview?.slice(0, 500),
      });
      return [];
    }

    const data = await res.json();
    const seasons: TwizzitSeason[] = Array.isArray(data)
      ? data
      : data?.seasons ?? [];
    log("seasons.parsed", {
      rid,
      count: seasons.length,
      sample: seasons.slice(0, 5).map((s) => ({
        id: s?.id,
        name: s?.name,
        start: seasonStart(s),
        end: seasonEnd(s),
      })),
    });
    return seasons.filter((s) => typeof s?.id === "number");
  } catch (e) {
    err("seasons.error", { rid, error: e instanceof Error ? e.message : e });
    return [];
  }
};

const resolveSeasonId = (
  requestedSeasonId: string | null,
  seasons: TwizzitSeason[]
): { seasonId: number | null; seasonName: string | null; source: string } => {
  const named = (id: number | null) => {
    const match = seasons.find((s) => s.id === id);
    return match?.name ?? null;
  };

  // 1. Explicit request parameter wins.
  if (requestedSeasonId) {
    const parsed = Number.parseInt(requestedSeasonId, 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      return { seasonId: parsed, seasonName: named(parsed), source: "param" };
    }
  }

  // 2. Environment override (TWIZZIT_SEASON_ID) for manual pinning.
  if (envSeasonId) {
    const parsed = Number.parseInt(envSeasonId, 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      return { seasonId: parsed, seasonName: named(parsed), source: "env" };
    }
  }

  // 3. Season currently linked to our organization.
  // Twizzit marks EVERY season as active:true, so `active` is useless here.
  // `current-organizations` only contains our org id for the running season.
  const currentForOrg = seasons.filter((s) =>
    (s["current-organizations"] ?? []).some(
      (org) => String(org).trim() === String(twizzitOrgId)
    )
  );
  if (currentForOrg.length > 0) {
    const pick = [...currentForOrg].sort((a, b) => {
      const aTs = Date.parse(seasonStart(a) ?? "") || 0;
      const bTs = Date.parse(seasonStart(b) ?? "") || 0;
      return bTs - aTs || b.id - a.id;
    })[0];
    return {
      seasonId: pick.id,
      seasonName: pick.name ?? null,
      source: "twizzit-current-organizations",
    };
  }

  // 4. Season that contains today's date.
  const now = Date.now();
  const current = seasons.find((s) => {
    const start = seasonStart(s);
    const end = seasonEnd(s);
    if (!start || !end) return false;
    const startTs = Date.parse(start);
    const endTs = Date.parse(end);
    if (Number.isNaN(startTs) || Number.isNaN(endTs)) return false;
    return startTs <= now && now <= endTs;
  });
  if (current) {
    return {
      seasonId: current.id,
      seasonName: current.name ?? null,
      source: "twizzit-active",
    };
  }

  // 4. Most recently started season.
  const sorted = [...seasons].sort((a, b) => {
    const aTs = Date.parse(seasonStart(a) ?? "") || 0;
    const bTs = Date.parse(seasonStart(b) ?? "") || 0;
    return bTs - aTs || b.id - a.id;
  });
  if (sorted.length > 0) {
    return {
      seasonId: sorted[0].id,
      seasonName: sorted[0].name ?? null,
      source: "twizzit-latest",
    };
  }

  // 5. Hardcoded fallback.
  return {
    seasonId: FALLBACK_SEASON_ID,
    seasonName: null,
    source: "fallback",
  };
};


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
    const limitParam = requestUrl.searchParams.get("limit");
    const limit =
      limitParam === null || limitParam === ""
        ? undefined
        : Number.parseInt(limitParam, 10);

    if (limit !== undefined && (Number.isNaN(limit) || limit < 0)) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid limit parameter" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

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

    // RESOLVE SEASON (dynamic: explicit param > env > active season from Twizzit > fallback)
    const seasons = await fetchSeasons(token, rid);

    if (requestUrl.searchParams.get("seasons") === "1") {
      return new Response(
        JSON.stringify({ success: true, seasons }, null, 2),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const seasonResolution = resolveSeasonId(
      requestUrl.searchParams.get("season-id"),
      seasons
    );
    log("season.resolved", { rid, ...seasonResolution });

    if (!seasonResolution.seasonId) {
      throw new Error("Could not determine a Twizzit season id");
    }

    // FETCH TEAMS
    const teamLimit =
      limit !== undefined ? Math.min(Math.max(limit, 1), 100) : 100;
    const teamsUrl = `${TWIZZIT_API_BASE}/groups?organization-ids[]=${twizzitOrgId}&season-id=${seasonResolution.seasonId}&group-type=1&limit=${teamLimit}&page=1`;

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
    let teams: TwizzitTeam[] = Array.isArray(teamsData)
      ? teamsData
      : teamsData.teams || [];

    if (limit !== undefined) {
      teams = teams.slice(0, limit);
    }

    log("teams.parsed", {
      rid,
      count: teams.length,
      sample_ids: teams.slice(0, 5).map((t) => t?.id ?? null),
    });

    // Wipe existing teams before inserting fresh data
    log("db.delete.begin", { rid });
    const { error: deleteError } = await supabase.from("teams").delete().neq("id", "00000000-0000-0000-0000-000000000000");
    if (deleteError) {
      err("db.delete.error", { rid, code: deleteError.code, message: deleteError.message });
      throw deleteError;
    }
    log("db.delete.done", { rid });

    // Contact name cache
    const contactNameCache = new Map<number, string | null>();

    const resolveContactName = async (
      contactId: number | null | undefined
    ): Promise<string | null> => {
      if (!contactId) return null;

      if (contactNameCache.has(contactId)) {
        return contactNameCache.get(contactId) ?? null;
      }

      const contactsUrl = `${TWIZZIT_API_BASE}/contacts?organization-ids[]=${twizzitOrgId}&contact-ids[]=${contactId}`;
      log("contacts.request", { rid, url: contactsUrl, contactId });

      const contactsRes = await fetch(contactsUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });

      log("contacts.response", {
        rid,
        contactId,
        status: contactsRes.status,
        ok: contactsRes.ok,
      });

      if (!contactsRes.ok) {
        const preview = await contactsRes.text().catch(() => "<unreadable>");
        err("contacts.failed", {
          rid,
          contactId,
          status: contactsRes.status,
          bodyPreview: preview?.slice(0, 500),
        });
        contactNameCache.set(contactId, null);
        return null;
      }

      const contactsData = await contactsRes.json();
      const name =
        Array.isArray(contactsData) && contactsData.length > 0
          ? contactsData[0]?.name ?? null
          : null;

      contactNameCache.set(contactId, name ?? null);
      return name ?? null;
    };

    const mappedRows: Array<{
      twizzit_id: number;
      name: string;
      description: string | null;
      age_group: string | null;
      season: string | null;
      image_url: string | undefined;
      active: boolean;
      raw: TwizzitTeam;
      updated_at: string;
      team_manager: string | null;
      coach: string | null;
    }> = [];

    for (const team of teams) {
      const groupContactsUrl = `${TWIZZIT_API_BASE}/group-contacts?organization-ids[]=${twizzitOrgId}&group-ids[]=${team.id}`;
      log("group_contacts.request", { rid, url: groupContactsUrl, teamId: team.id });

      const groupContactsRes = await fetch(groupContactsUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });

      log("group_contacts.response", {
        rid,
        teamId: team.id,
        status: groupContactsRes.status,
        ok: groupContactsRes.ok,
      });

      let groupContacts: GroupContact[] = [];
      if (groupContactsRes.ok) {
        groupContacts = await groupContactsRes.json();
      } else {
        const preview = await groupContactsRes.text().catch(() => "<unreadable>");
        err("group_contacts.failed", {
          rid,
          teamId: team.id,
          status: groupContactsRes.status,
          bodyPreview: preview?.slice(0, 500),
        });
      }

      const getContactNamesByFunction = async (
        functionId: number
      ): Promise<string | null> => {
        const contacts = groupContacts.filter(
          (contact) => contact.contactFunctionId === functionId
        );
        if (contacts.length === 0) return null;

        const names = await Promise.all(
          contacts.map((contact) => resolveContactName(contact.contactId))
        );
        const filteredNames = names.filter(
          (name): name is string =>
            typeof name === "string" && name.trim().length > 0
        );

        if (filteredNames.length === 0) return null;
        return filteredNames.join(", ");
      };

      const [trainerName, coachName] = await Promise.all([
        getContactNamesByFunction(TRAINER_FUNCTION_ID),
        getContactNamesByFunction(COACH_FUNCTION_ID),
      ]);

      const now = new Date().toISOString();
      const row = {
        twizzit_id: team.id,
        name: team.name,
        description: team["short-name"]
          ? `Short name: ${team["short-name"]}`
          : null,
        age_group: extractAgeGroup(team.name),
        season: team.season?.name || null,
        image_url: team.image,
        active: true,
        raw: team,
        updated_at: now,
        team_manager: trainerName,
        coach: coachName,
      };

      const { error: insertError } = await supabase.from("teams").insert(row);
      if (insertError) {
        err("db.insert.error", { rid, teamName: row.name, code: insertError.code, message: insertError.message });
        throw insertError;
      }

      mappedRows.push(row);
    }

    log("rows.mapped", {
      rid,
      count: mappedRows.length,
      sample_names: mappedRows.slice(0, 5).map((r) => r.name),
    });

    const t1 = performance.now();
    log("invoke.success", { rid, ms: Math.round(t1 - t0) });

    return new Response(
      JSON.stringify({
        success: true,
        count: mappedRows.length,
        season: seasonResolution,
        message: `Successfully synced ${mappedRows.length} teams (season ${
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
