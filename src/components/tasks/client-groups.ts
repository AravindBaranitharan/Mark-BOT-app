import type {
  BoardClientOption,
  BoardTeamOption,
} from "@/lib/board/types";

export interface ClientGroup {
  key: string;
  label: string;
  /** Set for the user's own teams (shows the client count) */
  team?: BoardTeamOption;
  clients: BoardClientOption[];
}

const byName = (a: BoardClientOption, b: BoardClientOption) =>
  a.name.localeCompare(b.name);

/**
 * Switcher order:
 *  1. the user's own teams, in `myTeams` order (an empty team still appears);
 *  2. every other client: one "Other clients" group when the user has teams,
 *     otherwise grouped by the client's team name (A-Z, "No team" last).
 */
export function buildClientGroups(
  clients: BoardClientOption[],
  myTeams: BoardTeamOption[],
): ClientGroup[] {
  const groups: ClientGroup[] = myTeams.map((team) => ({
    key: `team:${team.id}`,
    label: team.name,
    team,
    clients: clients.filter((c) => c.team?.id === team.id).sort(byName),
  }));

  const mine = new Set(myTeams.map((t) => t.id));
  const others = clients.filter((c) => !c.team || !mine.has(c.team.id));
  if (others.length === 0) return groups;

  if (myTeams.length > 0) {
    groups.push({
      key: "other",
      label: "Other clients",
      clients: [...others].sort(byName),
    });
    return groups;
  }

  const byTeam = new Map<string, ClientGroup>();
  for (const client of others) {
    const key = client.team ? `named:${client.team.id}` : "no-team";
    const existing = byTeam.get(key);
    if (existing) existing.clients.push(client);
    else {
      byTeam.set(key, {
        key,
        label: client.team?.name ?? "No team",
        clients: [client],
      });
    }
  }
  const named = [...byTeam.values()]
    .filter((g) => g.key !== "no-team")
    .sort((a, b) => a.label.localeCompare(b.label));
  const noTeam = byTeam.get("no-team");
  for (const group of [...named, ...(noTeam ? [noTeam] : [])]) {
    group.clients.sort(byName);
    groups.push(group);
  }
  return groups;
}

/** Clients in the order the groups show them. */
export function flattenGroups(groups: ClientGroup[]): BoardClientOption[] {
  return groups.flatMap((g) => g.clients);
}
