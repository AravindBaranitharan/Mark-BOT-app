import type { UserRole } from "@prisma/client";
import { MANAGEMENT_ROLES, WORK_FUNCTIONS, WORK_FUNCTION_DEFINITIONS, type WorkFunction } from "./constants";

const normalise = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Work functions a single free-text title (or staff position) stands for. Pure. Aliases
 * match as whole words, so "Video Editing Head" is an Editing Head and not also a plain
 * Video Editor. A head title never doubles as the role it leads.
 */
export function functionsForTitle(title: string | null | undefined): WorkFunction[] {
  if (!title) return [];
  const text = ` ${normalise(title)} `;
  const matched = WORK_FUNCTIONS.filter((fn) =>
    WORK_FUNCTION_DEFINITIONS[fn].aliases.some((alias) => text.includes(` ${normalise(alias)} `)),
  );
  if (matched.includes("editing_head")) return matched.filter((fn) => fn !== "video_editor");
  if (matched.includes("content_head")) return matched.filter((fn) => fn !== "script_writer");
  return matched;
}

export interface WorkFunctionSource {
  title?: string | null;
}

/** Work functions across a person's team titles and (optionally) their staff position. */
export function resolveWorkFunctions(
  memberships: WorkFunctionSource[],
  position?: string | null,
): Set<WorkFunction> {
  const result = new Set<WorkFunction>();
  for (const m of memberships) for (const fn of functionsForTitle(m.title)) result.add(fn);
  for (const fn of functionsForTitle(position)) result.add(fn);
  return result;
}

export function isManagementRole(role: UserRole | string | undefined | null): boolean {
  return !!role && (MANAGEMENT_ROLES as readonly string[]).includes(role);
}

/**
 * Functions that carry authority beyond a team's own work: Sales can onboard clients and
 * the two heads sign off internal QC. Their titles may only be given or changed by someone
 * with MANAGE_TEAM_MEMBERS (Directors and Project Managers), never by a Team Manager,
 * who could otherwise title themselves into the power.
 */
export const PRIVILEGED_FUNCTIONS: readonly WorkFunction[] = ["sales", "content_head", "editing_head"];

export const PRIVILEGED_TITLE_MESSAGE =
  "Only Directors and Project Managers can give or change the Sales, Content Head and Video Editing Head team roles";

export function isPrivilegedTitle(title: string | null | undefined): boolean {
  return functionsForTitle(title).some((fn) => PRIVILEGED_FUNCTIONS.includes(fn));
}
