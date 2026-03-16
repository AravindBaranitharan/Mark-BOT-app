import { ComponentType } from "react";
import { TeamTypeScreenProps } from "./types";
import { DefaultTeamScreen } from "./default/default-team-screen";
import { ContentCreationTeamScreen } from "./content-creation/content-creation-team-screen";
import { SocialMediaMarketingTeamScreen } from "./social-media-marketing/social-media-marketing-team-screen";
import { DesigningTeamScreen } from "./designing/designing-team-screen";

// Registry mapping teamTypeId to component
export const TEAM_TYPE_SCREENS: Record<
  string,
  ComponentType<TeamTypeScreenProps>
> = {
  "content-creation": ContentCreationTeamScreen,
  "social-media-marketing": SocialMediaMarketingTeamScreen,
  "designing": DesigningTeamScreen,
  // Add more team types here as they're implemented
  // "videography": VideographyTeamScreen,
};

export const DEFAULT_TEAM_SCREEN = DefaultTeamScreen;

// Export types
export type { TeamTypeScreenProps } from "./types";
export type { Team } from "./types";
