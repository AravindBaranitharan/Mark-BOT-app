/**
 * Preset job roles a staff member can hold within a team (TeamMembership.title).
 * Custom values are also allowed, so this list is only a convenience.
 */
export const TEAM_ROLE_PRESETS = [
  "Videographer",
  "Video Editor",
  "Photographer",
  "Scriptwriter",
  "Content Writer",
  "Graphic Designer",
  "Social Media Manager",
  "Account Manager",
  "Sales Executive",
  "Content Head",
  "Video Editing Head",
] as const;

export const MAX_TEAM_ROLE_LENGTH = 50;
