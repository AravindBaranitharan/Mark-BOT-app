export interface Team {
  id: string;
  name: string;
  description: string;
  teamTypeId: string;
  teamType?: {
    id: string;
    name: string;
    color: string;
    icon?: string;
  };
  showInSidebar?: boolean;
  members: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    title?: string | null;
    avatar?: string;
    isActive?: boolean;
  }>;
  clients: Array<{
    id: string;
    name: string;
    email: string;
    company?: string;
    inventoryVideos?: number;
    hasScheduledShoots?: boolean;
    scheduledShootsCount?: number;
    requiresTopicsApproval?: boolean;
    isClosed?: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
  color?: string;
}

export interface TeamTypeScreenProps {
  team: Team;
  teamId: string;
  loading?: boolean;
  onRefresh?: () => void;
}
