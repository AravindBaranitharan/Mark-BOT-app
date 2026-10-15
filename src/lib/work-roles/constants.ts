import { UserRole } from "@prisma/client";

/**
 * Business roles from the ERP SRD, mapped onto the app's existing access roles.
 *
 * Access is still decided by `UserRole` (see src/lib/rbac/config.ts) and by team
 * membership. A "work function" is only the job someone does inside a team; it decides
 * which work queues a person sees and which steps they may act on. It never grants a
 * route or an action that their UserRole does not already allow, and nothing in this
 * file changes the RBAC matrix.
 *
 * A person's work functions are read from their team titles (TeamMembership.title) and
 * their staff position (User.position), both free text, through the aliases below.
 */
export const WORK_FUNCTIONS = [
  "sales",
  "script_writer",
  "content_head",
  "video_editor",
  "editing_head",
  "videographer",
  "social_media_manager",
  "designer",
] as const;

export type WorkFunction = (typeof WORK_FUNCTIONS)[number];

export interface WorkFunctionDefinition {
  label: string;
  /** The UserRole this business role normally holds. Informational: used by docs and staff UI hints. */
  usualRole: UserRole;
  /** Team access level (TeamMembership.role) this function normally holds. */
  usualTeamRole: "member" | "manager";
  /** Team type (src/lib/constants/team-types.ts) this function usually sits in. */
  usualTeamType: string;
  /** Title fragments that identify the function. A title matches when it contains an alias as whole words. */
  aliases: readonly string[];
}

export const WORK_FUNCTION_DEFINITIONS: Record<WorkFunction, WorkFunctionDefinition> = {
  sales: {
    label: "Sales",
    usualRole: UserRole.TEAM_MEMBER,
    usualTeamRole: "member",
    usualTeamType: "sales-marketing",
    aliases: ["sales", "business development", "bdm", "bde"],
  },
  script_writer: {
    label: "Script Writer",
    usualRole: UserRole.TEAM_MEMBER,
    usualTeamRole: "member",
    usualTeamType: "content-creation",
    aliases: ["scriptwriter", "script writer", "content writer", "copywriter"],
  },
  content_head: {
    label: "Content Head",
    usualRole: UserRole.TEAM_MANAGER,
    usualTeamRole: "manager",
    usualTeamType: "content-creation",
    aliases: ["content head", "head of content", "content lead"],
  },
  video_editor: {
    label: "Video Editor",
    usualRole: UserRole.TEAM_MEMBER,
    usualTeamRole: "member",
    usualTeamType: "content-creation",
    aliases: ["video editor", "editor"],
  },
  editing_head: {
    label: "Editing Head",
    usualRole: UserRole.TEAM_MANAGER,
    usualTeamRole: "manager",
    usualTeamType: "content-creation",
    aliases: ["video editing head", "editing head", "editing lead", "head of editing"],
  },
  videographer: {
    label: "Videographer",
    usualRole: UserRole.TEAM_MEMBER,
    usualTeamRole: "member",
    usualTeamType: "videography",
    aliases: ["videographer", "cinematographer", "photographer"],
  },
  social_media_manager: {
    label: "Social Media Manager",
    usualRole: UserRole.TEAM_MEMBER,
    usualTeamRole: "member",
    usualTeamType: "social-media",
    aliases: ["social media", "smm"],
  },
  designer: {
    label: "Designer",
    usualRole: UserRole.TEAM_MEMBER,
    usualTeamRole: "member",
    usualTeamType: "general",
    aliases: ["designer", "graphic"],
  },
};

/**
 * Roles with authority over every team's work. They are not "functions": a Director or
 * Project Manager can step into any queue by their UserRole alone.
 */
export const MANAGEMENT_ROLES: readonly UserRole[] = [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER];
