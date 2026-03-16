export type TeamTypeDefinition = {
  id: string;
  name: string;
  color: string;
  icon: string;
  description?: string;
};

export const DEFAULT_TEAM_TYPE_ID = "general";

export const TEAM_TYPE_CONFIG: Record<string, TeamTypeDefinition> = {
  general: {
    id: "general",
    name: "General Teams",
    color: "#6B7280",
    icon: "users",
    description: "Cross-functional or unclassified teams",
  },
  "content-creation": {
    id: "content-creation",
    name: "Content Creation",
    color: "#3B82F6",
    icon: "clapperboard",
    description: "Teams responsible for end-to-end content production",
  },
  "sales-marketing": {
    id: "sales-marketing",
    name: "Sales & Marketing",
    color: "#10B981",
    icon: "megaphone",
    description: "Revenue and marketing enablement teams",
  },
  "community-building": {
    id: "community-building",
    name: "Community Building",
    color: "#F59E0B",
    icon: "handshake",
    description: "Audience engagement and loyalty initiatives",
  },
  videography: {
    id: "videography",
    name: "Videography",
    color: "#1E3A8A",
    icon: "video",
    description: "Camera crews and on-set specialists",
  },
  tech: {
    id: "tech",
    name: "Tech",
    color: "#8B5CF6",
    icon: "cpu",
    description: "Engineering and platform development",
  },
  "social-media": {
    id: "social-media",
    name: "Social Media",
    color: "#EF4444",
    icon: "share-2",
    description: "Organic and paid social media management",
  },
  operations: {
    id: "operations",
    name: "Operations",
    color: "#0EA5E9",
    icon: "settings",
    description: "Process optimization and logistical support",
  },
  rnd: {
    id: "rnd",
    name: "R&D",
    color: "#14B8A6",
    icon: "flask-conical",
    description: "Innovation, experimentation, and research",
  },
  mastermind: {
    id: "mastermind",
    name: "Mastermind",
    color: "#9333EA",
    icon: "brain",
    description: "Strategy and executive leadership team",
  },
  "business-development": {
    id: "business-development",
    name: "Business Development",
    color: "#047857",
    icon: "briefcase-business",
    description: "Partnerships and revenue growth initiatives",
  },
  designing: {
    id: "designing",
    name: "Designing",
    color: "#DB2777",
    icon: "pen-tool",
    description: "Graphic and experience design specialists",
  },
  admin: {
    id: "admin",
    name: "Admin",
    color: "#F97316",
    icon: "shield-check",
    description: "Administrative and compliance support",
  },
  finance: {
    id: "finance",
    name: "Finance",
    color: "#22C55E",
    icon: "piggy-bank",
    description: "Accounting, budgeting, and financial planning",
  },
  "social-media-marketing": {
    id: "social-media-marketing",
    name: "Social Media Marketing",
    color: "#BE123C",
    icon: "share-2",
    description: "Campaign execution across social channels",
  },
  "core-team": {
    id: "core-team",
    name: "Core Team",
    color: "#2563EB",
    icon: "users-round",
    description: "Executive oversight and cross-team leadership",
  },
};

export const TEAM_TYPES_LIST: TeamTypeDefinition[] = Object.values(
  TEAM_TYPE_CONFIG
);

export const getTeamTypeDefinition = (
  teamTypeId?: string | null
): TeamTypeDefinition => {
  if (!teamTypeId) {
    return TEAM_TYPE_CONFIG[DEFAULT_TEAM_TYPE_ID];
  }

  return (
    TEAM_TYPE_CONFIG[teamTypeId] ?? {
      id: teamTypeId,
      name: teamTypeId
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" "),
      color: "#6B7280",
      icon: TEAM_TYPE_CONFIG[DEFAULT_TEAM_TYPE_ID].icon,
    }
  );
};
