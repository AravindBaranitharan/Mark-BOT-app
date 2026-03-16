# Social Media Marketing Team Screen - Implementation Plan & Design Document

**Version:** 1.0  
**Date:** December 2024  
**Status:** Planning Phase

---

## 📋 Table of Contents

1. [Overview](#overview)
2. [Requirements Summary](#requirements-summary)
3. [Database Schema Changes](#database-schema-changes)
4. [Routing Structure](#routing-structure)
5. [Component Architecture](#component-architecture)
6. [API Endpoints](#api-endpoints)
7. [Feature Breakdown](#feature-breakdown)
8. [Implementation Phases](#implementation-phases)
9. [Technical Considerations](#technical-considerations)

---

## Overview

This document outlines the implementation plan for the Social Media Marketing team screen, a specialized interface for managing social media posting schedules, client assignments, and content posting workflows.

### Key Differentiators

- **Separate from Team Assignment**: Client-to-manager assignment is independent from team assignment (content creation teams use `teamId`, this uses manager assignment)
- **Many-to-One Relationship**: Multiple clients can be assigned to one social media manager, but each client has only one manager
- **Monthly Posting Calendar**: Posting dates are calculated per month, with automatic generation on the 3rd-to-last day of each month
- **Posting Status Tracking**: Tracks posted, missed, and planned posts with backlog management

---

## Requirements Summary

### Core Features

1. **Manager Cards** - Display all members of the social-media-marketing team with "Manage Clients" button
2. **Client Assignment** - Many-to-one assignment of clients to managers with conflict handling
3. **Client Inventory** - Shows only clients assigned to the current manager
4. **Posting Schedule Form** - Required fields: Initial posting date, frequency, posting time, billing date
5. **Posting Calendar** - Monthly view showing posted/missed/planned dates with backlog count
6. **Daily Posting List** - Table showing today's required posts with posted/planned actions
7. **Designer Todo Assignment** - Integration with existing DailyTodo system for design tasks
8. **Client Inline Panel** - Shows posting details form or actual details based on completion status

### Business Rules

- **Posting Frequency**: "Daily" or "Alternate Days"
- **Posting Time**: Single consistent time per client
- **Date Generation**: Generate dates for current month only; generate next month on 3rd-to-last day of current month
- **Status Types**: `posted`, `missed`, `planned`
- **Backlog**: Missed posts that are not yet planned or posted

---

## Database Schema Changes

### New Models

#### 1. `SocialMediaManagerAssignment`

Many-to-one relationship between clients and social media managers.

```prisma
model SocialMediaManagerAssignment {
  id        String   @id @default(cuid())
  clientId  String   @unique
  managerId String   // User ID (member of social-media-marketing team)
  assignedAt DateTime @default(now())
  assignedBy String?  // User ID who made the assignment

  // Relations
  client  Client @relation(fields: [clientId], references: [id], onDelete: Cascade)
  manager User   @relation(fields: [managerId], references: [id], onDelete: Cascade)

  @@map("social_media_manager_assignments")
}

// Add to Client model
// socialMediaManagerAssignment SocialMediaManagerAssignment?

// Add to User model
// socialMediaManagedClients SocialMediaManagerAssignment[]
```

#### 2. `ClientPostingSchedule`

Stores posting configuration for each client.

```prisma
model ClientPostingSchedule {
  id                String   @id @default(cuid())
  clientId          String   @unique
  initialPostingDate DateTime // Starting date for posting
  frequency         String   // "daily" | "alternate_days"
  postingTime       String   // Time in HH:MM format (24-hour)
  billingDate       Int?     // Day of month for billing (1-31, e.g., 20 for 20th)
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  // Relations
  client            Client @relation(fields: [clientId], references: [id], onDelete: Cascade)
  postingRecords    ClientPostingRecord[]

  @@map("client_posting_schedules")
}

// Add to Client model
// postingSchedule ClientPostingSchedule?
```

#### 3. `ClientPostingRecord`

Tracks individual posting dates and their status.

```prisma
model ClientPostingRecord {
  id                    String   @id @default(cuid())
  clientId              String
  scheduleId            String
  scheduledDate         DateTime // The date this post was scheduled for
  status                String   // "posted" | "missed" | "planned"
  postedDate            DateTime? // Actual date when posted (if status is "posted")
  plannedDate           DateTime? // Rescheduled date (if status is "planned")
  isBacklog             Boolean  @default(false) // True if this was a missed post that hasn't been handled
  notes                 String?
  createdAt             DateTime @default(now())
  updatedAt             DateTime @updatedAt

  // Relations
  client                Client @relation(fields: [clientId], references: [id], onDelete: Cascade)
  schedule              ClientPostingSchedule @relation(fields: [scheduleId], references: [id], onDelete: Cascade)

  @@unique([clientId, scheduledDate]) // One record per client per date
  @@index([clientId, scheduledDate])
  @@index([scheduleId])
  @@map("client_posting_records")
}

// Add to Client model
// postingRecords ClientPostingRecord[]
```

### Migration Strategy

1. Create new models in schema
2. Add relations to existing Client and User models
3. Create migration file
4. Seed existing data if needed (optional)

---

## Routing Structure

### Current State

- All teams currently use `/teams/[id]` route
- Route is generic and shows different content based on `teamTypeId`

### Proposed Solution

**Option A: Hybrid Routing (Recommended)**

- Keep `/teams/[id]` for generic teams (backward compatible)
- Add specific routes for specialized teams:
  - `/teams/team-social-media-marketing` → Social Media Marketing screen
  - Future: `/teams/[team-name]` for other specialized teams

**Implementation:**

1. Create `/teams/team-social-media-marketing/page.tsx`
2. Update sidebar navigation to use specific route when `showInSidebar` is enabled
3. Keep `/teams/[id]` as fallback for teams without custom routes

**Route Resolution Logic:**

```typescript
// In teams page router logic
const teamRoutes: Record<string, string> = {
  "team-social-media-marketing": "/teams/team-social-media-marketing",
  // Future: add more specialized routes
};

// In sidebar
const getTeamHref = (team: Team) => {
  return teamRoutes[team.id] || `/teams/${team.id}`;
};
```

**Option B: Dynamic Route with Type Detection**

- Modify `/teams/[id]/page.tsx` to detect team type and render appropriate component
- More maintainable but less explicit

**Decision: Option A (Hybrid Routing)** - Provides clear separation and easier maintenance

---

## Component Architecture

### Main Screen: `SocialMediaMarketingTeamPage`

Located at: `src/app/teams/team-social-media-marketing/page.tsx`

**Structure:**

```
SocialMediaMarketingTeamPage
├── Header (Team name, description)
├── ManagerCardsSection
│   ├── ManagerCard[] (one per team member)
│   │   ├── Avatar, Name
│   │   └── "Manage Clients" Button
│   └── ManageClientsDialog (opens from button)
│       ├── ClientList (with assignment badges)
│       ├── ClientCard (shows manager badge if assigned)
│       └── ConfirmationDialog (for reassignment)
├── ClientInventorySection (shows current manager's clients)
│   ├── ClientGrid
│   └── ClientCard → Opens ClientInlinePanel
│       └── ClientInlinePanel (contains individual client posting calendar)
│           ├── PostingCalendarView (monthly view for this client)
│           ├── Legend (posted/missed/planned/backlog)
│           └── BacklogCount Badge
├── DailyPostingListSection (similar to attendance screen layout)
│   ├── Left Side: PostingCalendarView (monthly view for all manager's clients)
│   │   ├── Calendar (color-coded dates)
│   │   ├── Legend (posted/missed/planned/backlog)
│   │   └── BacklogCount Badge
│   └── Right Side: DailyPostingTable
│       ├── Title: "Today's Posting List" (or "Posting List for [selected date]")
│       ├── DatePicker/Date Display (shows selected date from calendar)
│       └── PostingTable
│           ├── Columns: Client Name, Time, Status, Actions
│           └── Row Actions: Posted | Planned buttons
└── DesignerTodosSection
    └── TeamWeeklyTodos (modified for designing team members)
```

### New Components

#### 1. `ManagerCardsSection`

- Fetches all members of social-media-marketing team
- Displays manager cards with "Manage Clients" button
- Opens `ManageClientsDialog`

**Location:** `src/components/social-media/manager-cards-section.tsx`

#### 2. `ManageClientsDialog`

- Lists all clients with assignment status
- Shows manager badge on assigned clients
- Handles assignment with confirmation for reassignment
- Toast notifications on assignment

**Location:** `src/components/social-media/manage-clients-dialog.tsx`

#### 3. `ClientPostingScheduleForm`

- Form with required fields:
  - Initial Posting Date (date picker)
  - Frequency (select: "Daily" | "Alternate Days")
  - Posting Time (time picker, 24-hour format)
  - Billing Date (number input, 1-31)
- Explicit "Save" button
- Validation for all fields

**Location:** `src/components/social-media/client-posting-schedule-form.tsx`

#### 4. `PostingCalendarView` (Main Screen - All Clients)

- Monthly calendar similar to attendance calendar
- Shows posting dates for all manager's clients
- Color-coded dates:
  - Green: Posted
  - Red: Missed
  - Yellow: Planned
  - Gray: Backlog (missed + not planned)
- Click on date updates daily posting table (shows posts for that date)
- Positioned on left side (1/3 width) of DailyPostingListSection

**Location:** `src/components/social-media/posting-calendar-view.tsx`

#### 5. `ClientPostingCalendarView` (Individual Client - Inline Panel)

- Monthly calendar showing only one client's posting dates
- Color-coded dates:
  - Green: Posted
  - Red: Missed
  - Yellow: Planned
  - Gray: Backlog (missed + not planned)
- Click on date shows posting details dialog for this client
- Integrated into `SocialMediaClientInlinePanel`

**Location:** `src/components/social-media/client-posting-calendar-view.tsx`

#### 6. `DailyPostingListSection`

- Two-column layout (similar to attendance screen)
- Left: `PostingCalendarView` (1/3 width)
- Right: `DailyPostingListTable` (2/3 width)
- Calendar click updates table date
- Default to today's date on page load

**Location:** `src/components/social-media/daily-posting-list-section.tsx`

#### 7. `DailyPostingListTable`

- Table showing posts for selected date (default: today)
- Positioned on right side (2/3 width)
- Title: "Today's Posting List" or "Posting List for [selected date]"
- Columns: Client Name, Time, Status, Actions
- Actions: "Posted" and "Planned" buttons (replace with status text when selected)
- Calculates posts based on start date + frequency
- Similar styling to attendance records table

**Location:** `src/components/social-media/daily-posting-list-table.tsx`

#### 8. `SocialMediaClientInlinePanel`

- Wrapper around existing `ClientInlinePanel`
- Checks if `ClientPostingSchedule` exists
- If not: Shows `ClientPostingScheduleForm`
- If yes: Shows modified `ClientInlinePanel` with posting details
- Includes individual client posting calendar (`ClientPostingCalendarView`)

**Location:** `src/components/social-media/social-media-client-inline-panel.tsx`

#### 9. `PostingDateDetailsDialog`

- Shows details for a specific posting date
- Allows marking as posted/planned
- Shows client info, scheduled time, status

**Location:** `src/components/social-media/posting-date-details-dialog.tsx`

### Modified Components

#### 1. `ClientInlinePanel`

- Add posting schedule section when viewing from social media marketing context
- Display posting stats (posted/missed/planned count)

#### 2. `TeamWeeklyTodos`

- Filter team members to only show "Designing" team members
- Make visible to all social media managers (not just assigner)

---

## API Endpoints

### Client-Manager Assignment

#### `POST /api/social-media/managers/:managerId/clients`

Assign a client to a manager (replaces if already assigned).

**Request:**

```json
{
  "clientId": "client_123"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "assignment_123",
    "clientId": "client_123",
    "managerId": "user_456",
    "assignedAt": "2024-12-01T10:00:00Z"
  }
}
```

#### `GET /api/social-media/managers/:managerId/clients`

Get all clients assigned to a manager.

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "client_123",
      "name": "Client Name",
      "email": "client@example.com",
      "assignment": {
        "id": "assignment_123",
        "assignedAt": "2024-12-01T10:00:00Z",
        "assignedBy": "user_789"
      }
    }
  ]
}
```

#### `GET /api/clients/:clientId/manager-assignment`

Get manager assignment for a client.

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "assignment_123",
    "managerId": "user_456",
    "manager": {
      "id": "user_456",
      "name": "Manager Name",
      "email": "manager@example.com"
    },
    "assignedAt": "2024-12-01T10:00:00Z"
  }
}
```

#### `DELETE /api/social-media/managers/:managerId/clients/:clientId`

Remove client assignment from manager.

### Posting Schedule

#### `POST /api/clients/:clientId/posting-schedule`

Create or update posting schedule.

**Request:**

```json
{
  "initialPostingDate": "2024-12-01T00:00:00Z",
  "frequency": "daily",
  "postingTime": "10:00",
  "billingDate": 20
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "schedule_123",
    "clientId": "client_123",
    "initialPostingDate": "2024-12-01T00:00:00Z",
    "frequency": "daily",
    "postingTime": "10:00",
    "billingDate": 20
  }
}
```

#### `GET /api/clients/:clientId/posting-schedule`

Get posting schedule for a client.

#### `GET /api/clients/:clientId/posting-records?month=2024-12`

Get posting records for a client in a specific month.

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "record_123",
      "scheduledDate": "2024-12-01T00:00:00Z",
      "status": "posted",
      "postedDate": "2024-12-01T10:05:00Z",
      "isBacklog": false
    }
  ]
}
```

### Posting Records

#### `POST /api/posting-records/:recordId/status`

Update posting record status.

**Request:**

```json
{
  "status": "posted",
  "postedDate": "2024-12-01T10:05:00Z" // Optional, auto-set if not provided
}
```

or

```json
{
  "status": "planned",
  "plannedDate": "2024-12-05T10:00:00Z"
}
```

#### `POST /api/posting-records/generate-month`

Generate posting records for a specific month (called on 3rd-to-last day).

**Request:**

```json
{
  "clientId": "client_123",
  "month": "2024-12" // YYYY-MM format
}
```

### Calendar & Stats

#### `GET /api/social-media/managers/:managerId/posting-calendar?month=2024-12`

Get calendar data for a manager (all their clients' posts in a month).

**Response:**

```json
{
  "success": true,
  "data": {
    "posted": ["2024-12-01", "2024-12-02"],
    "missed": ["2024-12-03"],
    "planned": ["2024-12-05"],
    "backlog": ["2024-12-03"],
    "backlogCount": 1
  }
}
```

#### `GET /api/social-media/managers/:managerId/daily-posts?date=2024-12-01`

Get all posts scheduled for a specific date for a manager.

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "record_123",
      "clientId": "client_123",
      "client": {
        "id": "client_123",
        "name": "Client Name"
      },
      "scheduledDate": "2024-12-01T00:00:00Z",
      "postingTime": "10:00",
      "status": "pending",
      "isBacklog": false
    }
  ]
}
```

---

## Feature Breakdown

### Phase 1: Database & API Foundation

#### 1.1 Database Schema

- [ ] Add `SocialMediaManagerAssignment` model
- [ ] Add `ClientPostingSchedule` model
- [ ] Add `ClientPostingRecord` model
- [ ] Add relations to Client and User models
- [ ] Create migration
- [ ] Test migration on dev database

#### 1.2 API Endpoints - Assignment

- [ ] `POST /api/social-media/managers/:managerId/clients`
- [ ] `GET /api/social-media/managers/:managerId/clients`
- [ ] `GET /api/clients/:clientId/manager-assignment`
- [ ] `DELETE /api/social-media/managers/:managerId/clients/:clientId`

#### 1.3 API Endpoints - Posting Schedule

- [ ] `POST /api/clients/:clientId/posting-schedule`
- [ ] `GET /api/clients/:clientId/posting-schedule`
- [ ] `PUT /api/clients/:clientId/posting-schedule`

#### 1.4 API Endpoints - Posting Records

- [ ] `GET /api/clients/:clientId/posting-records?month=YYYY-MM`
- [ ] `POST /api/posting-records/:recordId/status`
- [ ] `POST /api/posting-records/generate-month`
- [ ] Helper function: Calculate posting dates based on frequency

#### 1.5 API Endpoints - Calendar & Daily Posts

- [ ] `GET /api/social-media/managers/:managerId/posting-calendar?month=YYYY-MM`
- [ ] `GET /api/social-media/managers/:managerId/daily-posts?date=YYYY-MM-DD`

### Phase 2: Routing & Basic UI

#### 2.1 Routing

- [ ] Create `/teams/team-social-media-marketing/page.tsx`
- [ ] Update sidebar to use specific route when `teamId === "team-social-media-marketing"` and `showInSidebar === true`
- [ ] Add route constants/mapping for future specialized routes

#### 2.2 Manager Cards Section

- [ ] Create `ManagerCardsSection` component
- [ ] Fetch team members from social-media-marketing team
- [ ] Display manager cards with avatar and name
- [ ] Add "Manage Clients" button to each card

#### 2.3 Manage Clients Dialog

- [ ] Create `ManageClientsDialog` component
- [ ] Fetch all clients
- [ ] Show manager assignment badges on client cards
- [ ] Handle client selection
- [ ] Show confirmation dialog for reassignment
- [ ] Implement assignment API call
- [ ] Toast notifications on success/error

### Phase 3: Posting Schedule & Client Inventory

#### 3.1 Client Inventory Section

- [ ] Create section to display manager's assigned clients
- [ ] Fetch clients assigned to current manager
- [ ] Display client cards (similar to teams screen)
- [ ] Open inline panel on click

#### 3.2 Posting Schedule Form

- [ ] Create `ClientPostingScheduleForm` component
- [ ] Date picker for initial posting date
- [ ] Select dropdown for frequency ("Daily" | "Alternate Days")
- [ ] Time picker for posting time (24-hour format)
- [ ] Number input for billing date (1-31)
- [ ] Form validation (all fields required)
- [ ] Save button with loading state
- [ ] API integration

#### 3.3 Client Inline Panel Integration

- [ ] Create `SocialMediaClientInlinePanel` wrapper
- [ ] Check if posting schedule exists
- [ ] Show form if not exists
- [ ] Show modified inline panel if exists
- [ ] Add individual client posting calendar section (monthly view)
- [ ] Add posting stats section (posted/missed/planned count)
- [ ] Calendar shows only this client's posting dates
- [ ] Click on calendar date shows posting details dialog

### Phase 4: Posting Calendar

#### 4.1 Posting Calendar View (Main Screen - All Clients)

- [ ] Create `PostingCalendarView` component (for manager's all clients)
- [ ] Monthly calendar similar to attendance calendar
- [ ] Fetch posting records for all manager's clients for selected month
- [ ] Color-code dates: posted (green), missed (red), planned (yellow), backlog (gray)
- [ ] Calculate backlog count across all clients
- [ ] Display backlog badge
- [ ] Click on date updates the daily posting table (shows posts for that date)
- [ ] Calendar positioned on left side (similar to attendance screen)

#### 4.2 Individual Client Posting Calendar (In Inline Panel)

- [ ] Create `ClientPostingCalendarView` component (for single client)
- [ ] Monthly calendar showing only this client's posting dates
- [ ] Color-code dates: posted (green), missed (red), planned (yellow), backlog (gray)
- [ ] Calculate backlog count for this client only
- [ ] Display backlog badge
- [ ] Click on date to show posting details dialog for this client
- [ ] Integrated into `SocialMediaClientInlinePanel`

#### 4.3 Posting Date Details Dialog

- [ ] Create `PostingDateDetailsDialog` component
- [ ] Show client info, scheduled time, status
- [ ] Allow marking as posted/planned
- [ ] For planned: show date picker for rescheduled date
- [ ] Update posting record via API

#### 4.4 Date Generation Logic

- [ ] Helper function to calculate posting dates for a month
  - Handle "daily": every day
  - Handle "alternate_days": every other day from initial date
- [ ] Generate records for current month when schedule is created/updated
- [ ] Background job/cron to generate next month on 3rd-to-last day
- [ ] API endpoint to trigger generation manually (for testing)

### Phase 5: Daily Posting List (Similar to Attendance Layout)

#### 5.1 Daily Posting List Section Layout

- [ ] Create `DailyPostingListSection` component
- [ ] Two-column layout (similar to attendance screen):
  - **Left Column (1/3 width)**: PostingCalendarView (main calendar for all clients)
  - **Right Column (2/3 width)**: DailyPostingTable
- [ ] Calendar on left shows selected month
- [ ] Clicking date on calendar updates table to show posts for that date
- [ ] Default to today's date on page load

#### 5.2 Daily Posting List Table

- [ ] Create `DailyPostingListTable` component
- [ ] Position on right side (2/3 width)
- [ ] Title: "Today's Posting List" or "Posting List for [selected date]"
- [ ] Display selected date above table (from calendar selection)
- [ ] Fetch daily posts for selected date
- [ ] Table columns: Client Name, Time, Status, Actions
- [ ] Display posting records for selected date
- [ ] Calculate posts dynamically if records don't exist yet
- [ ] Similar styling to attendance records table

#### 5.3 Posting Actions

- [ ] "Posted" button: Mark as posted (auto-set postedDate to now)
- [ ] "Planned" button: Open dialog to select planned date
- [ ] Replace buttons with status text when status is set
- [ ] Update via API and refresh table
- [ ] Toast notification on status update

### Phase 6: Designer Todos

#### 6.1 Todo Integration

- [ ] Modify `TeamWeeklyTodos` to accept team filter prop
- [ ] Filter to show only "Designing" team members
- [ ] Make todos visible to all social media managers
- [ ] Ensure todos are created with correct team context
- [ ] Test todo assignment and visibility

### Phase 7: Polish & Testing

#### 7.1 Error Handling

- [ ] Handle API errors gracefully
- [ ] Show user-friendly error messages
- [ ] Handle edge cases (no clients, no schedule, etc.)

#### 7.2 Loading States

- [ ] Add skeletons for all sections
- [ ] Loading states for API calls
- [ ] Optimistic UI updates where appropriate

#### 7.3 Responsive Design

- [ ] Ensure all components are responsive
- [ ] Test on mobile, tablet, desktop
- [ ] Verify calendar view on small screens

#### 7.4 Testing

- [ ] Test client assignment flow
- [ ] Test posting schedule creation
- [ ] Test date generation logic
- [ ] Test posting status updates
- [ ] Test calendar view
- [ ] Test daily posting list
- [ ] Test todo integration

---

## Technical Considerations

### Date Generation Algorithm

```typescript
function calculatePostingDates(
  initialDate: Date,
  frequency: "daily" | "alternate_days",
  month: Date // First day of the month
): Date[] {
  const dates: Date[] = [];
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  let currentDate = new Date(initialDate);

  // If initial date is before month, find first occurrence in month
  if (currentDate < month) {
    if (frequency === "daily") {
      currentDate = new Date(year, monthIndex, 1);
    } else {
      // For alternate days, find next occurrence
      while (currentDate < month) {
        currentDate = addDays(currentDate, 2);
      }
    }
  }

  while (
    currentDate.getMonth() === monthIndex &&
    currentDate <= new Date(year, monthIndex, daysInMonth)
  ) {
    dates.push(new Date(currentDate));

    if (frequency === "daily") {
      currentDate = addDays(currentDate, 1);
    } else {
      currentDate = addDays(currentDate, 2);
    }
  }

  return dates;
}
```

### Automatic Month Generation

**Option 1: Background Job (Recommended)**

- Use a cron job or scheduled task
- Run on 3rd-to-last day of month at specific time
- Generate records for next month for all clients with posting schedules

**Option 2: On-Demand with API**

- Create API endpoint to generate month
- Call manually or via scheduled external service
- For MVP: Manual trigger, future: automated

**Implementation:**

```typescript
// API: POST /api/posting-records/generate-next-month
// Triggered manually or via cron
async function generateNextMonthRecords() {
  const today = new Date();
  const nextMonth = addMonths(today, 1);
  const nextMonthStart = startOfMonth(nextMonth);

  // Get all clients with posting schedules
  const schedules = await prisma.clientPostingSchedule.findMany({
    include: { client: true },
  });

  for (const schedule of schedules) {
    const dates = calculatePostingDates(
      schedule.initialPostingDate,
      schedule.frequency,
      nextMonthStart
    );

    // Create records for each date
    for (const date of dates) {
      await prisma.clientPostingRecord.upsert({
        where: {
          clientId_scheduledDate: {
            clientId: schedule.clientId,
            scheduledDate: date,
          },
        },
        update: {},
        create: {
          clientId: schedule.clientId,
          scheduleId: schedule.id,
          scheduledDate: date,
          status: "pending",
          isBacklog: false,
        },
      });
    }
  }
}
```

### Backlog Calculation

```typescript
// Backlog = Missed posts that haven't been planned or posted
const backlogCount = await prisma.clientPostingRecord.count({
  where: {
    clientId: { in: managerClientIds },
    status: "missed",
    isBacklog: true,
    postedDate: null,
    plannedDate: null,
  },
});
```

### Status Flow

```
pending → posted (when marked as posted)
pending → missed (when date passes without action)
missed → planned (when rescheduled)
missed → posted (when posted on later date)
planned → posted (when actually posted)
```

### Time Zone Considerations

- Store all dates as UTC in database
- Convert to user's local timezone for display
- Use date-fns-tz or similar for conversions

---

## Future Enhancements

1. **Notification System**: Push notifications for upcoming posts
2. **Bulk Actions**: Mark multiple posts as posted/planned
3. **Posting History**: Detailed history of all posts
4. **Analytics**: Posting performance metrics
5. **Content Calendar**: Integration with content creation pipeline
6. **Automated Posting**: Integration with social media APIs
7. **Template System**: Reusable posting schedules

---

## Open Questions / Decisions Needed

1. **Timezone Handling**: Confirm timezone strategy (UTC storage, local display)
2. **Automatic Status Updates**: Should system auto-mark as "missed" when date passes?
3. **Historical Data**: Should we generate past months' records retroactively?
4. **Multiple Posting Times**: Future support for multiple times per day?
5. **Posting Content**: Should we link posts to actual reel/content?
6. **Billing Integration**: How should posting records integrate with invoice generation?

---

## References

- Existing Attendance Calendar: `src/app/attendance/page.tsx`
- Existing Client Inline Panel: `src/components/teams/client-inline-panel.tsx`
- Existing Team Weekly Todos: `src/components/teams/team-weekly-todos.tsx`
- Existing Calendar View: `src/components/calendar/calendar-view.tsx`
- Team Types: `src/lib/constants/team-types.ts`

---

**Document Status:** ✅ Ready for Review  
**Next Steps:** Review and approve plan, then begin Phase 1 implementation
