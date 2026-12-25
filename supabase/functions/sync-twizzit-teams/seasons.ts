export interface TwizzitSeason {
  id: number;
  name?: string;
  "current-organizations"?: string[];
  "start-date"?: string;
  "end-date"?: string;
  startDate?: string;
  endDate?: string;
}

export type SeasonChoice = {
  seasonId: number;
  seasonName: string | null;
  source: string;
};

const startOf = (s: TwizzitSeason): number =>
  Date.parse(s["start-date"] ?? s.startDate ?? "");
const endOf = (s: TwizzitSeason): number =>
  Date.parse(s["end-date"] ?? s.endDate ?? "");
const newestFirst = (a: TwizzitSeason, b: TwizzitSeason): number =>
  (startOf(b) || 0) - (startOf(a) || 0) || b.id - a.id;

const parseId = (value: string | null | undefined): number | null => {
  const id = Number.parseInt(value ?? "", 10);
  return id > 0 ? id : null;
};

/**
 * Decide which season to sync. The sync replaces every team, so guessing is
 * worse than stopping: without a usable season list this throws, unless the
 * season was given explicitly.
 */
export async function chooseSeason(options: {
  requested: string | null;
  pinned?: string;
  orgId: string;
  getSeasons: () => Promise<TwizzitSeason[]>;
  now?: number;
}): Promise<SeasonChoice> {
  const { requested, pinned, orgId, getSeasons, now = Date.now() } = options;

  const explicit = parseId(requested) ?? parseId(pinned);
  if (explicit) {
    // The list only adds a readable name here.
    const known = await getSeasons().catch(() => [] as TwizzitSeason[]);
    return {
      seasonId: explicit,
      seasonName: known.find((s) => s.id === explicit)?.name ?? null,
      source: parseId(requested) ? "param" : "env",
    };
  }

  const seasons = [...(await getSeasons())].sort(newestFirst);
  const pick = (season: TwizzitSeason, source: string): SeasonChoice => ({
    seasonId: season.id,
    seasonName: season.name ?? null,
    source,
  });

  // Twizzit marks every season as active, but links only the running one to the club.
  const linked = seasons.find((s) =>
    (s["current-organizations"] ?? []).some(
      (org) => String(org).trim() === orgId,
    ),
  );
  if (linked) return pick(linked, "twizzit-current-organizations");

  const running = seasons.find((s) => startOf(s) <= now && now <= endOf(s));
  if (running) return pick(running, "twizzit-active");

  if (seasons.length > 0) return pick(seasons[0], "twizzit-latest");
  throw new Error("Could not determine a Twizzit season");
}
