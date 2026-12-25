export interface TwizzitTeam {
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

export type TeamRow = {
  twizzit_id: number;
  name: string;
  description: string | null;
  age_group: string | null;
  season: string | null;
  image_url: string | null;
  active: true;
  team_manager: string | null;
  coach: string | null;
};

const TRAINER_FUNCTION_ID = 242098;
const COACH_FUNCTION_ID = 242093;

// A reply that is not a list (an error object, say) must not be read as "no data".
const asList = (data: unknown, path: string): unknown[] => {
  if (!Array.isArray(data))
    throw new Error(`Unexpected answer from Twizzit: ${path}`);
  return data;
};

const extractAgeGroup = (teamName: string): string | null => {
  const match = teamName.match(/U(\d+)/i);
  return match ? `U${match[1]}` : null;
};

/**
 * Build every row before anything is written. `getJson` must reject when a
 * Twizzit request fails: a partial result would replace good data with gaps.
 */
export async function buildTeamRows(
  teams: TwizzitTeam[],
  getJson: (path: string) => Promise<unknown>,
): Promise<TeamRow[]> {
  if (teams.length === 0) throw new Error("No teams returned by Twizzit");

  // Caching the promise means a contact shared by several teams costs one call.
  const nameLookups = new Map<number, Promise<string | null>>();
  const contactName = (contactId: number): Promise<string | null> => {
    let lookup = nameLookups.get(contactId);
    if (!lookup) {
      const path = `/contacts?contact-ids[]=${contactId}`;
      lookup = getJson(path).then((data) => {
        const [contact] = asList(data, path) as { name?: unknown }[];
        const name = contact?.name;
        return typeof name === "string" && name.trim() ? name : null;
      });
      nameLookups.set(contactId, lookup);
    }
    return lookup;
  };

  const rows: TeamRow[] = [];
  for (const team of teams) {
    const path = `/group-contacts?group-ids[]=${team.id}`;
    const contacts = asList(await getJson(path), path) as GroupContact[];
    const namesFor = async (functionId: number): Promise<string | null> => {
      const names = await Promise.all(
        contacts
          .filter((c) => c.contactFunctionId === functionId && c.contactId)
          .map((c) => contactName(c.contactId)),
      );
      return names.filter(Boolean).join(", ") || null;
    };
    const [trainer, coach] = await Promise.all([
      namesFor(TRAINER_FUNCTION_ID),
      namesFor(COACH_FUNCTION_ID),
    ]);

    rows.push({
      twizzit_id: team.id,
      name: team.name,
      description: team["short-name"]
        ? `Short name: ${team["short-name"]}`
        : null,
      age_group: extractAgeGroup(team.name),
      season: team.season?.name || null,
      image_url: team.image || null,
      active: true,
      team_manager: trainer,
      coach,
    });
  }
  return rows;
}
