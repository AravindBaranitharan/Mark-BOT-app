"use client";

import { TEAM_TYPE_SCREENS, DEFAULT_TEAM_SCREEN, TeamTypeScreenProps } from "./index";

export function TeamTypeRenderer(props: TeamTypeScreenProps) {
  const { team } = props;
  const teamTypeId = team.teamTypeId || "general";
  
  // Get the appropriate screen component for this team type
  const TeamScreen = TEAM_TYPE_SCREENS[teamTypeId] || DEFAULT_TEAM_SCREEN;
  
  return <TeamScreen {...props} />;
}
