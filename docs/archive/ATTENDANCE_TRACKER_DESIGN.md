# Attendance Tracker - Comprehensive Design Document

## Overview

This document outlines the complete design and implementation plan for the Attendance Tracker system, including role-based access, leave management, and paid leave tracking.

## User Roles & Permissions

### 1. Team Members & Team Managers

**View Access:**

- Only their own attendance records
- Personal calendar with attendance icons
- Personal leave/permission request status

**Actions:**

- Mark daily attendance (Present, Absent, Work From Home)
- Check-in/Check-out with timestamps
- Request leave (with reason)
- Request permission (late arrival, early departure, short leave)
- Request half-day

**Cannot:**

- View other staff attendance
- Approve/decline requests
- Export attendance records

### 2. Directors & Project Managers

**View Access:**

- All staff attendance records
- Today's attendance overview
- Date range attendance
- Individual staff attendance (via user selection)
- Calendar view with all staff
- Leave/permission requests for approval

**Actions:**

- All actions available to Team Members
- Approve/decline leave requests
- Approve/decline permission requests
- Filter by individual staff member
- Export attendance records
- View attendance statistics

## Core Features

### 1. Today's Attendance View

**Location:** Top of the page (always visible)
**Content:**

- Total staff count for today
- Present count
- Absent count
- Leave count
- Permission count
- Half-day count
- Work From Home count

**Behavior:**

- Always shows current day's stats
- Independent of date range selection
- Updates in real-time when attendance is marked

### 2. Date Range Selection

**Location:** Below today's stats, in Overview tab
**Functionality:**

- Select start and end dates
- Shows statistics for selected range
- Updates Calendar and Records tabs
- Does NOT affect today's stats

**Date Range Statistics Display:**

- Total records in range
- Present count
- Absent count
- Leave count
- Permission count
- Half-day count

### 3. User Filter (Directors/Project Managers Only)

**Location:** Overview tab, below date range picker
**Functionality:**

- Dropdown to select individual staff member
- "All Staff" option to see everyone
- When a user is selected, opens drawer with:
  - User's statistics
  - User's calendar view
  - User's attendance records
  - User's leave/permission requests

### 4. Calendar View

**Location:** Calendar tab
**Functionality:**

- Color-coded calendar with icons
- Click on date to see that day's attendance details
- Icons represent:
  - ✅ Present (Green)
  - ❌ Absent (Red)
  - 🏠 Work From Home (Blue)
  - 🏖️ Leave (Yellow)
  - ⏰ Permission (Orange)
  - 🕐 Half Day (Orange)

**For Team Members:**

- Shows only their own attendance

**For Directors/Project Managers:**

- Shows all staff attendance
- Can filter by selected user
- Clicking a date shows inline stats and records for that day

### 5. Attendance Records Table

**Location:** Records tab
**Columns:**

- Staff Name (Directors/Project Managers only)
- Date
- Status (with badge)
- Check-in Time
- Check-out Time
- Notes

**Features:**

- Filter by status (Present, Absent, Leave, etc.)
- Sortable columns
- Export to CSV
- Pagination for large datasets

### 6. Mark Attendance (Team Members/Team Managers)

**Location:** Button in header (for non-admins)
**Functionality:**

- Dialog to mark today's attendance
- Fields:
  - Date (default: today)
  - Status: Present, Absent, Work From Home
  - Check-in Time (time picker)
  - Check-out Time (time picker)
  - Notes (optional)
- Can only mark for current/future dates
- Cannot edit past attendance (unless admin)

### 7. Leave Request Management

#### Request Leave (Team Members/Team Managers/Project Managers)

**Location:** "My Requests" tab or header button
**Functionality:**

- Dialog to request leave
- Fields:
  - Start Date
  - End Date
  - Leave Type: Sick Leave, Casual Leave, Earned Leave, Compensatory Leave, Loss of Pay, Other
  - Reason (required)
- Status: Pending → Approved/Rejected

#### Approve/Decline Leave (Directors/Project Managers)

**Location:** "Leave Requests" tab
**Functionality:**

- Table showing all leave requests
- Columns:
  - Staff Name
  - Leave Type
  - Start Date
  - End Date
  - Reason
  - Status
  - Requested Date
  - Actions (Approve/Decline buttons)
- Filter by status: Pending, Approved, Rejected
- Approve action:
  - Updates status to Approved
  - Creates attendance records for leave dates
  - Tracks paid leave count
- Decline action:
  - Updates status to Rejected
  - Requires rejection reason

### 8. Permission Request Management

#### Request Permission (Team Members/Team Managers/Project Managers)

**Location:** "My Requests" tab or header button
**Functionality:**

- Dialog to request permission
- Fields:
  - Date
  - Permission Type: Late Arrival, Early Departure, Short Leave, Other
  - Start Time (for late arrival/short leave)
  - End Time (for early departure/short leave)
  - Reason (required)
- Status: Pending → Approved/Rejected

#### Approve/Decline Permission (Directors/Project Managers)

**Location:** "Leave Requests" tab (combined with leave requests)
**Functionality:**

- Table showing all permission requests
- Similar structure to leave requests
- Approve/Decline actions

### 9. Half-Day Request

**Location:** "My Requests" tab or header button
**Functionality:**

- Separate dialog for half-day requests
- Uses PermissionRequest API with PermissionType.SHORT_LEAVE
- Fields:
  - Date
  - Reason
  - Time range (optional)

### 10. Paid Leave Tracking (2 Paid Leaves per Month)

**New Feature to Implement:**

#### Database Schema Addition

```prisma
model MonthlyLeaveBalance {
  id            String   @id @default(cuid())
  userId        String
  year          Int      // e.g., 2024
  month         Int      // 1-12
  paidLeavesUsed Int     @default(0) // Count of paid leaves used
  unpaidLeavesUsed Int   @default(0) // Count of unpaid leaves used
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  user          User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, year, month])
  @@index([userId, year, month])
  @@map("monthly_leave_balances")
}
```

#### Logic:

1. When a leave is approved:
   - Check if it's a paid leave type (SICK_LEAVE, CASUAL_LEAVE, EARNED_LEAVE, COMPENSATORY_LEAVE)
   - For each day in the leave range:
     - Get or create MonthlyLeaveBalance for that month
     - If `paidLeavesUsed < 2`: Increment `paidLeavesUsed`
     - If `paidLeavesUsed >= 2`: Increment `unpaidLeavesUsed` (salary cut applies)
2. Display in UI:
   - Show monthly leave balance in user drawer
   - Show warning when approaching 2 paid leaves
   - Show "Unpaid Leave" badge for leaves beyond 2

### 11. Click on Specific Date

**Location:** Calendar view
**Functionality:**

- Click any date in calendar
- Shows inline stat cards for that day:
  - Total staff present
  - Total staff absent
  - Total on leave
  - Total with permission
  - Total half-day
- Shows attendance records table for that day
- For Directors/Project Managers: Shows all staff
- For Team Members: Shows only their own record

### 12. Export Attendance Records

**Location:** Records tab (Directors/Project Managers only)
**Functionality:**

- Export button in Records tab header
- Exports current filtered view to CSV
- Columns:
  - Staff Name
  - Date
  - Status
  - Check-in Time
  - Check-out Time
  - Notes
- Filename: `attendance-YYYY-MM-DD.csv`

## Screen Layout Structure

### For Team Members & Team Managers:

```
┌─────────────────────────────────────────────────┐
│ Header: "My Attendance" + [Mark Attendance]    │
└─────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────┐
│ Today's Statistics (7 cards)                  │
│ [Total] [Present] [Absent] [Leave] [Permission]│
│ [Half Day] [Work From Home]                    │
└─────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────┐
│ Tabs: [My Attendance] [My Requests]            │
├─────────────────────────────────────────────────┤
│ Tab: My Attendance                             │
│ ┌─────────────────────────────────────────────┐ │
│ │ [Mark Attendance] Button                    │ │
│ │                                             │ │
│ │ Calendar View (with icons)                  │ │
│ │ [Click date → shows stats + records]       │ │
│ │                                             │ │
│ │ My Attendance Records Table                 │ │
│ │ [Date] [Status] [Check-in] [Check-out]     │ │
│ └─────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────┤
│ Tab: My Requests                                │
│ ┌─────────────────────────────────────────────┐ │
│ │ Sub-tabs: [All] [Leave] [Permission]       │ │
│ │          [Half Day]                        │ │
│ │                                             │ │
│ │ Requests Table                              │ │
│ │ [Type] [Date] [Status] [Approver] [Reason] │ │
│ └─────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────┘
```

### For Directors & Project Managers:

```
┌─────────────────────────────────────────────────┐
│ Header: "Attendance Management"                 │
└─────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────┐
│ Today's Statistics (7 cards)                   │
│ [Total] [Present] [Absent] [Leave] [Permission]│
│ [Half Day] [Work From Home]                    │
└─────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────┐
│ Tabs: [Overview] [Calendar] [Records]          │
│      [Leave Requests]                           │
├─────────────────────────────────────────────────┤
│ Tab: Overview                                   │
│ ┌─────────────────────────────────────────────┐ │
│ │ Date Range Picker                           │ │
│ │                                             │ │
│ │ Date Range Statistics (6 cards)             │ │
│ │                                             │ │
│ │ User Selector: [All Staff ▼]               │ │
│ │ [Select user → opens drawer]                │ │
│ └─────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────┤
│ Tab: Calendar                                   │
│ ┌─────────────────────────────────────────────┐ │
│ │ Calendar View (all staff, color-coded)       │ │
│ │ [Click date → shows stats + records]       │ │
│ └─────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────┤
│ Tab: Records                                    │
│ ┌─────────────────────────────────────────────┐ │
│ │ [Export CSV] Button                        │ │
│ │ Status Filter: [All ▼]                     │ │
│ │                                             │ │
│ │ Attendance Records Table                    │ │
│ │ [Staff] [Date] [Status] [Check-in]         │ │
│ │ [Check-out] [Notes]                        │ │
│ └─────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────┤
│ Tab: Leave Requests                             │
│ ┌─────────────────────────────────────────────┐ │
│ │ Status Filter: [All/Pending/Approved/      │ │
│ │                Rejected]                    │ │
│ │                                             │ │
│ │ Requests Table                              │ │
│ │ [Staff] [Type] [Dates] [Reason] [Status]   │ │
│ │ [Actions: Approve/Decline]                 │ │
│ └─────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────┘
```

## Data Flow

### 1. Mark Attendance Flow

```
User clicks "Mark Attendance"
  → Opens MarkAttendanceDialog
  → User fills form (date, status, check-in/out, notes)
  → POST /api/attendance
  → Creates/updates Attendance record
  → Updates today's stats (if today's date)
  → Closes dialog
  → Refreshes calendar and records
```

### 2. Request Leave Flow

```
User clicks "Request Leave"
  → Opens LeaveRequestDialog
  → User fills form (dates, type, reason)
  → POST /api/leave-requests
  → Creates LeaveRequest with status=PENDING
  → Shows in "My Requests" tab
  → Director/PM sees in "Leave Requests" tab
```

### 3. Approve Leave Flow

```
Director/PM clicks "Approve" on leave request
  → PATCH /api/leave-requests/[id]/approve
  → Updates LeaveRequest status=APPROVED
  → Creates Attendance records for each day in range
  → Updates MonthlyLeaveBalance (paid/unpaid logic)
  → Refreshes leave requests table
  → Updates calendar view
```

### 4. Date Click Flow

```
User clicks date in calendar
  → setSelectedDate(date)
  → Filters attendances for that date
  → Calculates selectedDateStats
  → Shows inline stat cards
  → Shows attendance records table for that date
```

## Implementation Plan

### Phase 1: Database Schema Updates

1. Add `MonthlyLeaveBalance` model to schema
2. Run migration
3. Update Prisma client

### Phase 2: API Updates

1. Update `/api/leave-requests/[id]/approve` to track paid leaves
2. Add endpoint to get monthly leave balance: `/api/leave-balance?userId=&year=&month=`
3. Update attendance export to include all required fields

### Phase 3: UI Component Updates

1. Update `attendance/page.tsx` with proper role-based rendering
2. Ensure today's stats are always visible and independent
3. Add monthly leave balance display in user drawer
4. Add paid/unpaid leave indicators
5. Update calendar to show proper icons and colors
6. Ensure date click shows inline stats and records

### Phase 4: Testing

1. Test role-based access
2. Test paid leave tracking (2 paid leaves logic)
3. Test all request flows
4. Test export functionality
5. Test date range filtering

## Key Technical Decisions

1. **Today's Stats Independence:**

   - Use separate `todayAttendances` state
   - Fetch only on mount and when today's date changes
   - Do NOT refetch when date range changes

2. **Role-Based Rendering:**

   - Check `isAdmin` (DIRECTOR || PROJECT_MANAGER) for admin features
   - Check `isTeamManager` for team manager features
   - Default to team member view

3. **Paid Leave Tracking:**

   - Track at the monthly level
   - Increment on leave approval
   - Check before incrementing if already at 2 paid leaves

4. **Date Selection:**

   - Use `selectedDate` state
   - Filter attendances by `isSameDay(date, selectedDate)`
   - Show inline stats and records

5. **Export:**
   - Use current filtered `attendances` array
   - Convert to CSV format
   - Download as file

## Next Steps

1. Review this design document
2. Approve database schema changes
3. Implement Phase 1 (Database)
4. Implement Phase 2 (API)
5. Implement Phase 3 (UI)
6. Test and iterate
