# Team Type Screen Architecture Plan

## Problem Statement

Currently, all team detail screens are handled by a single file `/teams/[id]/page.tsx` (1459 lines). This file uses conditional rendering based on `teamTypeId` to show different content for different team types. As more team types are added, this approach becomes:

- **Unmaintainable**: Single file grows too large
- **Hard to extend**: Adding new team types requires modifying the main file
- **Poor separation of concerns**: All team type logic mixed together
- **Difficult to test**: Hard to test individual team type screens in isolation

## Current State

### Existing Team Types
1. `general` - Default/fallback team type
2. `content-creation` - Currently implemented in `/teams/[id]/page.tsx`
3. `social-media-marketing` - Has dedicated route `/teams/social-media-marketing/page.tsx`
4. `sales-marketing` - Not yet implemented
5. `community-building` - Not yet implemented
6. `videography` - Not yet implemented
7. `tech` - Not yet implemented
8. `social-media` - Not yet implemented
9. `operations` - Not yet implemented
10. `rnd` - Not yet implemented
11. `mastermind` - Not yet implemented
12. `business-development` - Not yet implemented
13. `designing` - Not yet implemented
14. `admin` - Not yet implemented
15. `finance` - Not yet implemented
16. `core-team` - Not yet implemented

### Current Implementation Issues

1. **Single File Handling Multiple Types**: `/teams/[id]/page.tsx` has 1459 lines with conditional logic like:
   ```typescript
   const isContentCreationTeam = teamTypeId === "content-creation";
   {teamTypeId === "content-creation" && <Component />}
   ```

2. **Inconsistent Routing**: 
   - Most teams use `/teams/[id]`
   - Social Media Marketing uses `/teams/social-media-marketing`
   - No clear pattern for when to use which

3. **Code Duplication**: Similar patterns repeated for different team types

## Proposed Solution: Component-Based Architecture

### Architecture Overview

```
/teams/[id]/page.tsx (Main Router - ~100 lines)
  └── TeamTypeRenderer (Component Router)
      ├── ContentCreationTeamScreen
      ├── SocialMediaMarketingTeamScreen
      ├── VideographyTeamScreen
      ├── SalesMarketingTeamScreen
      └── DefaultTeamScreen (fallback)
```

### Directory Structure

```
src/
├── app/
│   └── teams/
│       └── [id]/
│           └── page.tsx (Main router - delegates to components)
│
└── components/
    └── teams/
        ├── team-type-screens/          # New directory
        │   ├── index.ts               # Export all team type screens
        │   ├── team-type-renderer.tsx # Router component
        │   ├── content-creation/
        │   │   └── content-creation-team-screen.tsx
        │   ├── social-media-marketing/
        │   │   └── social-media-marketing-team-screen.tsx
        │   ├── videography/
        │   │   └── videography-team-screen.tsx
        │   ├── sales-marketing/
        │   │   └── sales-marketing-team-screen.tsx
        │   └── default/
        │       └── default-team-screen.tsx
        │
        └── shared/                     # Shared components across team types
            ├── team-header.tsx
            ├── team-stats-cards.tsx
            └── team-activity-logs.tsx
```

## Implementation Plan

### Phase 1: Refactoring Foundation (Week 1)

#### Step 1.1: Create Team Type Screen Registry
- Create `src/components/teams/team-type-screens/index.ts`
- Define a registry mapping `teamTypeId` to component
- Export a `TeamTypeRenderer` component that routes based on type

#### Step 1.2: Extract Shared Components
- Extract common UI patterns into shared components:
  - `TeamHeader` - Team name, icon, description, badge
  - `TeamStatsCards` - Member count, client count, inventory count
  - `TeamActivityLogs` - Activity logs section (already exists as `TeamLogsSection`)

#### Step 1.3: Create Default Team Screen
- Create `DefaultTeamScreen` component
- Shows basic team info (members, clients, stats)
- Used as fallback for team types without custom screens

### Phase 2: Extract Existing Team Types (Week 1-2)

#### Step 2.1: Extract Content Creation Team Screen
- Create `ContentCreationTeamScreen` component
- Move all content-creation specific logic from `/teams/[id]/page.tsx`
- Include:
  - Client inventory cards
  - Upcoming shoots table
  - Team calendar
  - Weekly todos
  - Shoot kanban drawer
  - Mark dates sheet
  - Date details dialog

#### Step 2.2: Extract Social Media Marketing Team Screen
- Move logic from `/teams/social-media-marketing/page.tsx` to component
- Update route to use the component-based approach
- Keep backward compatibility with existing route

#### Step 2.3: Refactor Main Router
- Simplify `/teams/[id]/page.tsx` to:
  1. Fetch team data
  2. Resolve team type
  3. Render `TeamTypeRenderer` with team data
- Remove all conditional rendering logic

### Phase 3: Add New Team Type Screens (Ongoing)

#### Step 3.1: Create Template for New Team Types
- Document the interface/contract for team type screens
- Create a template component showing the structure
- Add to registry

#### Step 3.2: Implement Remaining Team Types
- Create screens for each team type as needed
- Follow consistent patterns
- Reuse shared components where possible

## Technical Details

### Team Type Screen Interface

```typescript
interface TeamTypeScreenProps {
  team: Team;
  teamId: string;
  loading?: boolean;
  onRefresh?: () => void;
}

// Each team type screen component should:
// 1. Accept TeamTypeScreenProps
// 2. Handle its own data fetching if needed
// 3. Render team-specific UI
// 4. Use shared components where possible
```

### Team Type Registry

```typescript
// src/components/teams/team-type-screens/index.ts

import { ComponentType } from 'react';
import ContentCreationTeamScreen from './content-creation/content-creation-team-screen';
import SocialMediaMarketingTeamScreen from './social-media-marketing/social-media-marketing-team-screen';
import DefaultTeamScreen from './default/default-team-screen';

export type TeamTypeScreenComponent = ComponentType<TeamTypeScreenProps>;

export const TEAM_TYPE_SCREENS: Record<string, TeamTypeScreenComponent> = {
  'content-creation': ContentCreationTeamScreen,
  'social-media-marketing': SocialMediaMarketingTeamScreen,
  // Add more as they're implemented
};

export const DEFAULT_TEAM_SCREEN = DefaultTeamScreen;
```

### Team Type Renderer Component

```typescript
// src/components/teams/team-type-screens/team-type-renderer.tsx

'use client';

import { TEAM_TYPE_SCREENS, DEFAULT_TEAM_SCREEN } from './index';
import { TeamTypeScreenProps } from './types';

export function TeamTypeRenderer(props: TeamTypeScreenProps) {
  const { team } = props;
  const teamTypeId = team.teamTypeId || 'general';
  
  const TeamScreen = TEAM_TYPE_SCREENS[teamTypeId] || DEFAULT_TEAM_SCREEN;
  
  return <TeamScreen {...props} />;
}
```

### Simplified Main Router

```typescript
// src/app/teams/[id]/page.tsx

'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { TeamDetailSkeleton } from '@/components/layout/skeletons';
import { TeamTypeRenderer } from '@/components/teams/team-type-screens';
import { ComingSoonOverlay } from '@/components/layout/coming-soon-overlay';

export default function TeamPage() {
  const params = useParams();
  const identifier = params.id as string;
  const [team, setTeam] = useState<Team | null>(null);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Resolve identifier to team ID (existing logic)
  useEffect(() => {
    // ... existing identifier resolution logic
  }, [identifier]);

  // Fetch team data
  useEffect(() => {
    if (teamId) {
      fetchTeam();
    }
  }, [teamId]);

  if (loading) {
    return (
      <DashboardLayout loading={loading} skeleton={<TeamDetailSkeleton />}>
        <div />
      </DashboardLayout>
    );
  }

  if (!team) {
    return (
      <DashboardLayout>
        <div className="text-center py-12">
          <h2>Team not found</h2>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <ComingSoonOverlay
        message={`${team.name} Page is coming soon`}
        show={!team.showInSidebar}
      >
        <TeamTypeRenderer
          team={team}
          teamId={teamId!}
          loading={loading}
          onRefresh={fetchTeam}
        />
      </ComingSoonOverlay>
    </DashboardLayout>
  );
}
```

## Migration Strategy

### Backward Compatibility

1. **Keep existing routes working**: `/teams/[id]` continues to work
2. **Gradual migration**: Move team types one at a time
3. **No breaking changes**: Existing functionality preserved

### Route Resolution

- All teams use `/teams/[id]` (dynamic route)
- The router component determines which screen to show based on `teamTypeId`
- Special routes like `/teams/social-media-marketing` can redirect to `/teams/[id]` if desired

## Benefits

1. **Maintainability**: Each team type screen is isolated and easier to maintain
2. **Scalability**: Easy to add new team types without touching existing code
3. **Testability**: Each screen can be tested independently
4. **Code Reuse**: Shared components reduce duplication
5. **Type Safety**: TypeScript interfaces ensure consistency
6. **Developer Experience**: Clear structure makes it easy to find and modify code

## Implementation Checklist

### Phase 1: Foundation
- [ ] Create `team-type-screens` directory structure
- [ ] Create `TeamTypeRenderer` component
- [ ] Create team type registry
- [ ] Extract `TeamHeader` shared component
- [ ] Extract `TeamStatsCards` shared component
- [ ] Create `DefaultTeamScreen` component
- [ ] Create TypeScript interfaces/types

### Phase 2: Extract Existing Types
- [ ] Extract `ContentCreationTeamScreen` from main page
- [ ] Extract `SocialMediaMarketingTeamScreen` from dedicated route
- [ ] Refactor main router to use `TeamTypeRenderer`
- [ ] Test backward compatibility
- [ ] Update documentation

### Phase 3: Add New Types (As Needed)
- [ ] Create template/documentation for new team types
- [ ] Implement `VideographyTeamScreen`
- [ ] Implement `SalesMarketingTeamScreen`
- [ ] Implement other team types as requirements arise

## File Size Targets

- **Main router** (`/teams/[id]/page.tsx`): ~100-150 lines (down from 1459)
- **Each team type screen**: ~200-500 lines (depending on complexity)
- **Shared components**: ~50-200 lines each

## Testing Strategy

1. **Unit Tests**: Test each team type screen component in isolation
2. **Integration Tests**: Test the router component with different team types
3. **E2E Tests**: Test full flow from teams list to team detail page
4. **Regression Tests**: Ensure existing functionality still works after refactoring

## Documentation

- Update component documentation
- Create guide for adding new team types
- Document shared component APIs
- Update architecture diagrams

## Timeline Estimate

- **Phase 1**: 2-3 days
- **Phase 2**: 3-4 days
- **Phase 3**: Ongoing (as needed)

**Total Initial Refactoring**: ~1 week

## Next Steps

1. Review and approve this plan
2. Start with Phase 1 (Foundation)
3. Gradually migrate existing team types
4. Add new team types as requirements arise
