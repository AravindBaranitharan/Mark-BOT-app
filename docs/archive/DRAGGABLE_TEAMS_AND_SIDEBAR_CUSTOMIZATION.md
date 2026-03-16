# Team Draggable Cards & Sidebar Customization Implementation Guide

This document provides a comprehensive guide to implementing team draggable cards and sidebar customization features that were introduced in commit `52cdf253a0eb2f59c693d947778e4b83ef05b1c0`.

## Table of Contents

1. [Overview](#overview)
2. [Team Draggable Cards](#team-draggable-cards)
3. [Sidebar Customization](#sidebar-customization)
4. [Database Schema Changes](#database-schema-changes)
5. [API Endpoints](#api-endpoints)
6. [Component Architecture](#component-architecture)
7. [Implementation Steps](#implementation-steps)

---

## Overview

The implementation consists of three main features:

1. **Team Draggable Cards**: Allows Directors and Project Managers to reorder team cards on the Teams page by dragging and dropping them.
2. **Sidebar Customization**: Allows users to reorder sidebar items and hide optional items through a Settings page interface.
3. **Settings Page Integration**: Adds a new "Sidebar" tab to the Settings page for managing sidebar preferences.

---

## Team Draggable Cards

### Purpose

Enable Directors and Project Managers to reorder teams on the Teams page by dragging and dropping team cards. The order is persisted to the database and affects how teams are displayed.

### Key Components

#### 1. **SortableTeamCard Component** (`src/components/teams/sortable-team-card.tsx`)

A wrapper component that makes `TeamCard` draggable using `@dnd-kit/sortable`.

**Key Features:**

- Uses `useSortable` hook from `@dnd-kit/sortable`
- Shows drag handle (grip icon) when in edit mode
- Disables card actions (edit, delete, view) during drag
- Visual feedback during drag (opacity, border, ring)

**Props:**

```typescript
interface SortableTeamCardProps {
  team: any;
  onEdit?: (team: any) => void;
  onDelete?: (team: any) => void;
  onViewDetails?: (team: any) => void;
  userRole: string;
  isEditMode: boolean;
  disabled?: boolean;
}
```

**Implementation Details:**

- Drag handle appears in top-left corner when `isEditMode` is true
- Uses `CSS.Transform.toString(transform)` for smooth drag animations
- Applies visual styling during drag (opacity, ring, border)
- Disables pointer events on card during edit mode

#### 2. **Teams Page Updates** (`src/app/teams/page.tsx`)

**New State Variables:**

```typescript
const [isEditMode, setIsEditMode] = useState(false);
const [originalOrder, setOriginalOrder] = useState<string[]>([]);
const [isSaving, setIsSaving] = useState(false);
const [activeId, setActiveId] = useState<string | null>(null);
```

**New Functions:**

- `handleEditModeToggle()`: Toggles edit mode, saves/restores original order
- `handleSaveOrder()`: Saves new order to database via API
- `handleDragStart()`: Sets active drag item
- `handleDragEnd()`: Updates local state with new order
- `handleDragCancel()`: Clears active drag item

**Drag-and-Drop Setup:**

```typescript
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from "@dnd-kit/sortable";

const sensors = useSensors(
  useSensor(PointerSensor),
  useSensor(KeyboardSensor, {
    coordinateGetter: sortableKeyboardCoordinates,
  })
);
```

**UI Changes:**

- "Edit Order" button appears next to "Create Team" (for Directors/PMs)
- When in edit mode: "Cancel" and "Save Order" buttons appear
- Drag handles (grip icons) appear on cards
- Card actions (edit, delete, view) are disabled during edit mode

**Rendering Logic:**

```typescript
<DndContext
  sensors={sensors}
  collisionDetection={closestCenter}
  onDragStart={handleDragStart}
  onDragEnd={handleDragEnd}
  onDragCancel={handleDragCancel}
>
  <SortableContext
    items={teamsForDragDrop.map((t) => t.id)}
    strategy={rectSortingStrategy}
  >
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      {teamsForDragDrop.map((team) => (
        <SortableTeamCard
          key={team.id}
          team={team}
          onEdit={handleEditTeam}
          onDelete={handleDeleteTeam}
          onViewDetails={handleViewDetails}
          userRole={userRole}
          isEditMode={isEditMode}
        />
      ))}
    </div>
  </SortableContext>
  <DragOverlay>{/* Custom drag preview */}</DragOverlay>
</DndContext>
```

### Database Changes

**Schema Update** (`prisma/schema.prisma`):

```prisma
model Team {
  // ... existing fields
  displayOrder Int @default(0) // Order for displaying teams (lower = first)
  // ...
}
```

**Service Method** (`src/lib/db/services.ts`):

```typescript
async reorder(teamIds: string[]) {
  // Update displayOrder for all teams based on the provided order
  // teamIds[0] gets displayOrder = 0, teamIds[1] gets displayOrder = 1, etc.
  const updatePromises = teamIds.map((teamId, index) =>
    prisma.team.update({
      where: { id: teamId },
      data: { displayOrder: index },
    })
  );

  await Promise.all(updatePromises);
  return true;
}
```

**Query Update:**

```typescript
async findAll(includeInactive: boolean = false) {
  const teams = await prisma.team.findMany({
    where: whereClause,
    include: { /* ... */ },
    orderBy: {
      displayOrder: "asc", // Order by displayOrder
    },
  });
  // ...
}
```

### API Endpoint

**Route:** `src/app/api/teams/reorder/route.ts`

**Method:** `PATCH`

**Authentication:** Required (Directors and Project Managers only)

**Request Body:**

```json
{
  "teamIds": ["team-id-1", "team-id-2", "team-id-3"]
}
```

**Response:**

```json
{
  "success": true,
  "message": "Teams reordered successfully"
}
```

**Implementation:**

- Validates user permissions (DIRECTOR or PROJECT_MANAGER)
- Validates all team IDs exist
- Calls `teamService.reorder(teamIds)`
- Logs activity
- Returns success/error response

---

## Sidebar Customization

### Purpose

Allow users to customize their sidebar by:

1. Reordering items within sections (Production, Management, Teams)
2. Hiding/showing optional items (Assets, Scripts, Billing, Reports)
3. Persisting preferences per user

### Key Components

#### 1. **SidebarCustomization Component** (`src/components/settings/sidebar-customization.tsx`)

Main component for managing sidebar preferences.

**Key Features:**

- Drag-and-drop reordering within sections
- Toggle visibility for optional items
- Save/Cancel/Reset functionality
- Real-time preview (via custom event)

**State Management:**

```typescript
const [itemOrder, setItemOrder] =
  useState<Record<string, string[]>>(DEFAULT_ORDER);
const [hiddenItems, setHiddenItems] = useState<string[]>([]);
const [originalOrder, setOriginalOrder] =
  useState<Record<string, string[]>>(DEFAULT_ORDER);
const [originalHidden, setOriginalHidden] = useState<string[]>([]);
const [isLoading, setIsLoading] = useState(true);
const [isSaving, setIsSaving] = useState(false);
const [activeId, setActiveId] = useState<string | null>(null);
```

**Item Definitions:**

```typescript
const SIDEBAR_ITEMS = {
  dashboard: {
    name: "Dashboard",
    href: "/dashboard",
    icon: Home,
    section: "Production",
    optional: false,
  },
  assets: {
    name: "Assets",
    href: "/assets",
    icon: Play,
    section: "Production",
    optional: true,
  },
  scripts: {
    name: "Scripts",
    href: "/scripts",
    icon: ScrollText,
    section: "Production",
    optional: true,
  },
  calendar: {
    name: "Calendar",
    href: "/calendar",
    icon: Calendar,
    section: "Production",
    optional: false,
  },
  clients: {
    name: "Clients",
    href: "/clients",
    icon: Users,
    section: "Management",
    optional: false,
  },
  staff: {
    name: "Staff",
    href: "/staff",
    icon: User,
    section: "Management",
    optional: false,
  },
  billing: {
    name: "Billing",
    href: "/invoicing",
    icon: DollarSign,
    section: "Management",
    optional: true,
  },
  reports: {
    name: "Reports",
    href: "/analytics",
    icon: BarChart3,
    section: "Management",
    optional: true,
  },
  logs: {
    name: "Logs",
    href: "/logs",
    icon: History,
    section: "Management",
    optional: false,
  },
  teams: {
    name: "Teams",
    href: "/teams",
    icon: Users,
    section: "Teams",
    optional: false,
  },
};

const DEFAULT_ORDER = {
  Production: ["dashboard", "assets", "scripts", "calendar"],
  Management: ["clients", "staff", "billing", "reports", "logs"],
  Teams: ["teams"],
};
```

**Drag-and-Drop Implementation:**

- Uses `@dnd-kit/core` and `@dnd-kit/sortable`
- Reorders items within their respective sections
- Does NOT allow moving items between sections
- Individual team items (from Teams page) are NOT customizable (they use `displayOrder`)

**Save/Cancel/Reset:**

- **Save**: Sends PUT request to `/api/user/sidebar-preferences`
- **Cancel**: Restores `originalOrder` and `originalHidden`
- **Reset**: Sends DELETE request to reset to defaults

**Custom Event Dispatch:**

```typescript
// After successful save/reset
window.dispatchEvent(new CustomEvent("sidebar-preferences-updated"));
```

#### 2. **AppSidebar Updates** (`src/components/layout/app-sidebar.tsx`)

**New State:**

```typescript
const [sidebarPreferences, setSidebarPreferences] = useState<{
  itemOrder: Record<string, string[]>;
  hiddenItems: string[];
} | null>(null);
const [preferencesLoading, setPreferencesLoading] = useState(true);
```

**Fetch Preferences:**

```typescript
const fetchPreferences = useCallback(async () => {
  if (!session?.user?.id) {
    setPreferencesLoading(false);
    return;
  }

  try {
    setPreferencesLoading(true);
    const response = await fetch("/api/user/sidebar-preferences");
    const data = await response.json();

    if (data.success) {
      setSidebarPreferences({
        itemOrder: data.data.itemOrder || DEFAULT_ORDER,
        hiddenItems: data.data.hiddenItems || [],
      });
    }
  } catch (error) {
    console.error("Failed to fetch sidebar preferences:", error);
    setSidebarPreferences({
      itemOrder: DEFAULT_ORDER,
      hiddenItems: [],
    });
  } finally {
    setPreferencesLoading(false);
  }
}, [session?.user?.id]);
```

**Event Listener:**

```typescript
useEffect(() => {
  const handlePreferencesUpdate = () => {
    fetchPreferences();
  };

  window.addEventListener(
    "sidebar-preferences-updated",
    handlePreferencesUpdate
  );

  return () => {
    window.removeEventListener(
      "sidebar-preferences-updated",
      handlePreferencesUpdate
    );
  };
}, [fetchPreferences]);
```

**Navigation Building:**

```typescript
const navigationSections: NavigationSection[] = useMemo(() => {
  const itemOrder = sidebarPreferences?.itemOrder || DEFAULT_ORDER;
  const hiddenItems = sidebarPreferences?.hiddenItems || [];

  // Build sections based on preferences
  const sections: NavigationSection[] = [];

  // Production section
  const productionItems = (itemOrder.Production || DEFAULT_ORDER.Production)
    .map((itemId) => {
      const item = ITEM_ID_MAP[itemId];
      if (!item || hiddenItems.includes(itemId)) return null;
      return { ...item, itemId };
    })
    .filter(
      (item): item is NavigationItem & { itemId: string } => item !== null
    );

  // Similar for Management and Teams sections...

  return sections;
}, [contentCreationTeams, sidebarPreferences, session?.user?.id]);
```

**Key Points:**

- Items are filtered by `hiddenItems`
- Items are ordered by `itemOrder[section]`
- Dynamic team items are added to Teams section (ordered by `displayOrder` from Teams page)
- Individual team items cannot be hidden or reordered (only the main "Teams" item can be)

#### 3. **Settings Page Integration** (`src/app/settings/page.tsx`)

**New Tab:**

```typescript
<TabsTrigger value="sidebar">
  <Layout className="h-4 w-4 mr-2" />
  Sidebar
</TabsTrigger>
```

**Tab Content:**

```typescript
<TabsContent value="sidebar" className="space-y-6">
  <SidebarCustomization userId={session?.user?.id || ""} />
</TabsContent>
```

**Role-Based Visibility:**

- All users can access the Sidebar tab
- All users can customize their own sidebar
- System and Integrations tabs remain role-restricted (Directors and Project Managers)

### Database Changes

**Schema Update** (`prisma/schema.prisma`):

```prisma
model User {
  // ... existing fields
  sidebarPreference UserSidebarPreference? // Inverse relation
  // ...
}

model UserSidebarPreference {
  id          String   @id @default(cuid())
  userId      String   @unique
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  itemOrder   Json     // { "Production": ["dashboard", "assets", ...], "Management": [...], "Teams": [...] }
  hiddenItems String[] // ["assets", "scripts", ...]

  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@map("user_sidebar_preferences")
}
```

### API Endpoints

#### 1. **GET `/api/user/sidebar-preferences`**

Fetches user's sidebar preferences.

**Response:**

```json
{
  "success": true,
  "data": {
    "itemOrder": {
      "Production": ["dashboard", "assets", "scripts", "calendar"],
      "Management": ["clients", "staff", "billing", "reports", "logs"],
      "Teams": ["teams"]
    },
    "hiddenItems": ["assets", "scripts"]
  }
}
```

**Implementation:**

- Finds user by ID or email (handles mock users)
- Returns preferences if exists, otherwise returns defaults
- Handles missing users gracefully

#### 2. **PUT `/api/user/sidebar-preferences`**

Updates user's sidebar preferences.

**Request Body:**

```json
{
  "itemOrder": {
    "Production": ["dashboard", "calendar", "assets", "scripts"],
    "Management": ["clients", "staff", "logs", "billing", "reports"],
    "Teams": ["teams"]
  },
  "hiddenItems": ["assets", "scripts"]
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "itemOrder": {
      /* ... */
    },
    "hiddenItems": [
      /* ... */
    ]
  },
  "message": "Sidebar preferences updated successfully"
}
```

**Implementation:**

- Validates request body with Zod schema
- Finds user by ID or email
- Upserts preferences (creates if doesn't exist, updates if exists)
- Handles foreign key constraint errors

#### 3. **DELETE `/api/user/sidebar-preferences`**

Resets user's sidebar preferences to defaults.

**Response:**

```json
{
  "success": true,
  "message": "Sidebar preferences reset to default"
}
```

**Implementation:**

- Finds user by ID or email
- Deletes preferences record
- Sidebar will use defaults on next fetch

---

## Component Architecture

### File Structure

```
src/
├── app/
│   ├── api/
│   │   ├── teams/
│   │   │   └── reorder/
│   │   │       └── route.ts          # Team reorder API
│   │   └── user/
│   │       └── sidebar-preferences/
│   │           └── route.ts          # Sidebar preferences API
│   ├── settings/
│   │   └── page.tsx                 # Settings page with Sidebar tab
│   └── teams/
│       └── page.tsx                  # Teams page with drag-and-drop
├── components/
│   ├── layout/
│   │   └── app-sidebar.tsx          # Sidebar with preferences support
│   ├── settings/
│   │   └── sidebar-customization.tsx # Sidebar customization UI
│   └── teams/
│       └── sortable-team-card.tsx   # Draggable team card wrapper
└── lib/
    └── db/
        └── services.ts               # Team reorder service method
```

### Dependencies

**Package.json additions:**

```json
{
  "dependencies": {
    "@dnd-kit/core": "^6.3.1",
    "@dnd-kit/sortable": "^10.0.0",
    "@dnd-kit/utilities": "^3.2.2"
  }
}
```

---

## Implementation Steps

### Step 1: Database Schema Updates

1. Add `displayOrder` field to `Team` model:

   ```prisma
   displayOrder Int @default(0)
   ```

2. Create `UserSidebarPreference` model:

   ```prisma
   model UserSidebarPreference {
     id          String   @id @default(cuid())
     userId      String   @unique
     user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
     itemOrder   Json
     hiddenItems String[]
     createdAt   DateTime @default(now())
     updatedAt   DateTime @updatedAt
     @@map("user_sidebar_preferences")
   }
   ```

3. Add relation to `User` model:

   ```prisma
   sidebarPreference UserSidebarPreference?
   ```

4. Run migration:
   ```bash
   npx prisma migrate dev --name add_team_display_order_and_sidebar_preferences
   ```

### Step 2: Install Dependencies

```bash
npm install @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities
```

### Step 3: Team Draggable Cards

1. **Create `SortableTeamCard` component:**

   - Wrap `TeamCard` with `useSortable`
   - Add drag handle UI
   - Handle drag state and styling

2. **Update Teams page:**

   - Add drag-and-drop state management
   - Add edit mode toggle
   - Add save/cancel handlers
   - Wrap cards in `DndContext` and `SortableContext`

3. **Add service method:**

   - Implement `teamService.reorder(teamIds)`
   - Update `teamService.findAll()` to order by `displayOrder`

4. **Create API endpoint:**
   - Create `/api/teams/reorder/route.ts`
   - Validate permissions and team IDs
   - Call service method
   - Log activity

### Step 4: Sidebar Customization

1. **Create `SidebarCustomization` component:**

   - Define item mappings and default order
   - Implement drag-and-drop for reordering
   - Add hide/show toggles for optional items
   - Add save/cancel/reset functionality

2. **Update `AppSidebar` component:**

   - Add state for preferences
   - Fetch preferences on mount
   - Listen for preference update events
   - Apply preferences when building navigation

3. **Create API endpoints:**

   - GET `/api/user/sidebar-preferences`
   - PUT `/api/user/sidebar-preferences`
   - DELETE `/api/user/sidebar-preferences`

4. **Update Settings page:**
   - Add "Sidebar" tab
   - Render `SidebarCustomization` component

### Step 5: Testing

1. **Test Team Reordering:**

   - Verify only Directors/PMs can see "Edit Order" button
   - Test drag-and-drop functionality
   - Verify order persists after refresh
   - Test cancel functionality

2. **Test Sidebar Customization:**

   - Verify all users can access Sidebar tab
   - Test reordering items within sections
   - Test hiding/showing optional items
   - Verify preferences persist
   - Test reset to defaults
   - Verify sidebar updates immediately after save

3. **Test Edge Cases:**
   - Teams with null `displayOrder` (should default to 0)
   - Users without preferences (should use defaults)
   - Invalid team IDs in reorder request
   - Network errors during save

---

## Key Design Decisions

### 1. **Team Reordering**

- **Why `displayOrder` instead of array position?**

  - More efficient for database queries
  - Easier to maintain consistency
  - Supports gaps in ordering if needed

- **Why only Directors and PMs?**
  - Team order affects all users (appears in sidebar)
  - Should be controlled by management roles

### 2. **Sidebar Customization**

- **Why per-user preferences?**

  - Different users have different workflows
  - Personalization improves UX

- **Why not allow moving items between sections?**

  - Maintains logical grouping
  - Prevents confusion
  - Easier to maintain

- **Why not customize individual team items?**
  - Teams are dynamic (can be added/removed)
  - Order is already managed via Teams page
  - Reduces complexity

### 3. **Event-Based Sidebar Updates**

- **Why custom events instead of props/context?**
  - Settings page and Sidebar are not in same component tree
  - Custom events provide loose coupling
  - Easy to trigger from anywhere

---

## Troubleshooting

### Issue: Teams not ordering correctly

**Solution:** Ensure all teams have `displayOrder` set. Run:

```sql
UPDATE teams SET "displayOrder" = 0 WHERE "displayOrder" IS NULL;
```

### Issue: Sidebar not updating after save

**Solution:** Check that custom event is being dispatched and listened to:

```typescript
// In SidebarCustomization after save
window.dispatchEvent(new CustomEvent("sidebar-preferences-updated"));

// In AppSidebar
window.addEventListener("sidebar-preferences-updated", handlePreferencesUpdate);
```

### Issue: Drag-and-drop not working

**Solution:**

- Verify `@dnd-kit` packages are installed
- Check that `DndContext` wraps `SortableContext`
- Ensure `useSortable` is used in child components
- Verify sensors are properly configured

### Issue: Foreign key constraint errors

**Solution:** Ensure user exists in database before creating preferences:

```typescript
// Find user by ID first, then by email if needed
let user = await prisma.user.findUnique({ where: { id: session.user.id } });
if (!user && session.user.email) {
  user = await prisma.user.findUnique({ where: { email: session.user.email } });
}
```

---

## Future Enhancements

1. **Team Reordering:**

   - Add visual indicators for current order
   - Support bulk reordering
   - Add undo/redo functionality

2. **Sidebar Customization:**

   - Allow creating custom sections
   - Support keyboard shortcuts for navigation
   - Add preset configurations

3. **Performance:**
   - Cache sidebar preferences
   - Optimize drag-and-drop animations
   - Lazy load sidebar items

---

## References

- [@dnd-kit Documentation](https://docs.dndkit.com/)
- [Prisma Schema Reference](https://www.prisma.io/docs/reference/api-reference/prisma-schema-reference)
- [Next.js API Routes](https://nextjs.org/docs/api-routes/introduction)

---

**Last Updated:** November 2025  
**Commit:** `52cdf253a0eb2f59c693d947778e4b83ef05b1c0`
