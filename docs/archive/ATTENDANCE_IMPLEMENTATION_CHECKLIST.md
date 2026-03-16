# Attendance Tracker - Implementation Checklist

## ✅ Current Status
- [x] Basic attendance page structure
- [x] Today's stats display
- [x] Date range selection
- [x] Calendar view component
- [x] Attendance records table
- [x] Mark attendance dialog
- [x] Leave request dialog
- [x] Permission request dialog
- [x] Half-day request dialog
- [x] User attendance drawer
- [x] Leave requests section (approve/decline)
- [x] Request status section (for team members)
- [x] Export functionality

## 🔧 Required Improvements

### 1. Database Schema - Paid Leave Tracking
- [ ] Add `MonthlyLeaveBalance` model to `schema.prisma`
- [ ] Run `npx prisma migrate dev --name add_monthly_leave_balance`
- [ ] Update Prisma client: `npx prisma generate`

### 2. API Updates

#### Leave Approval API
- [ ] Update `/api/leave-requests/[id]/approve/route.ts`:
  - [ ] Check if leave type is paid (SICK_LEAVE, CASUAL_LEAVE, EARNED_LEAVE, COMPENSATORY_LEAVE)
  - [ ] For each day in leave range:
    - [ ] Get or create `MonthlyLeaveBalance` for that month
    - [ ] If `paidLeavesUsed < 2`: Increment `paidLeavesUsed`
    - [ ] If `paidLeavesUsed >= 2`: Increment `unpaidLeavesUsed`
  - [ ] Mark attendance records with leave status

#### New API Endpoint
- [ ] Create `/api/leave-balance/route.ts`:
  - [ ] GET: Fetch monthly leave balance for a user
  - [ ] Query params: `userId`, `year`, `month`
  - [ ] Returns: `{ paidLeavesUsed, unpaidLeavesUsed, remainingPaidLeaves }`

### 3. UI Component Updates

#### Main Attendance Page (`src/app/attendance/page.tsx`)
- [ ] Ensure role-based rendering is correct:
  - [ ] Team Members/Team Managers: Only see their own data
  - [ ] Directors/Project Managers: See all staff data
- [ ] Verify today's stats are independent of date range
- [ ] Add monthly leave balance display in user drawer
- [ ] Add paid/unpaid leave indicators in leave requests table

#### User Attendance Drawer (`src/components/attendance/user-attendance-drawer.tsx`)
- [ ] Add monthly leave balance section:
  - [ ] Show current month's paid leaves used
  - [ ] Show remaining paid leaves
  - [ ] Show unpaid leaves used
  - [ ] Show warning if approaching 2 paid leaves
- [ ] Display paid/unpaid status for each leave request

#### Calendar View (`src/components/attendance/attendance-calendar-view.tsx`)
- [ ] Ensure proper color coding:
  - [ ] Green: Present
  - [ ] Red: Absent
  - [ ] Blue: Work From Home
  - [ ] Yellow: Leave
  - [ ] Orange: Permission/Half Day
- [ ] Add proper icons for each status
- [ ] Ensure date click shows inline stats and records

#### Leave Requests Section (`src/components/attendance/leave-requests-section.tsx`)
- [ ] Add paid/unpaid leave indicator:
  - [ ] Show "Paid Leave" badge if within 2 paid leaves
  - [ ] Show "Unpaid Leave" badge if beyond 2 paid leaves
- [ ] Show monthly leave balance for each user in the table

#### Date Click Functionality
- [ ] In calendar view, clicking a date should:
  - [ ] Set `selectedDate` state
  - [ ] Show inline stat cards for that day
  - [ ] Show attendance records table for that day
  - [ ] Filter records by selected date

### 4. Role-Based Access Control

#### Team Members & Team Managers
- [ ] Can only see their own attendance
- [ ] Can mark their own attendance
- [ ] Can request leave/permission
- [ ] Cannot see other staff
- [ ] Cannot approve requests
- [ ] Cannot export records

#### Directors & Project Managers
- [ ] Can see all staff attendance
- [ ] Can filter by individual staff
- [ ] Can approve/decline requests
- [ ] Can export records
- [ ] Can see all statistics

### 5. Features Verification

#### Today's Attendance
- [ ] Always shows current day's stats
- [ ] Independent of date range selection
- [ ] Updates when attendance is marked

#### Date Range Selection
- [ ] Only affects Calendar and Records tabs
- [ ] Does NOT affect today's stats
- [ ] Shows date range statistics below filters

#### User Filter (Directors/PMs only)
- [ ] Dropdown to select staff member
- [ ] "All Staff" option
- [ ] Opens drawer when user selected
- [ ] Shows user's stats, calendar, records, requests

#### Calendar View
- [ ] Color-coded dates
- [ ] Icons for each status
- [ ] Click date to see that day's details
- [ ] Role-based: shows own data or all staff

#### Attendance Records
- [ ] Shows all required columns
- [ ] Filter by status
- [ ] Export to CSV
- [ ] Pagination (if needed)

#### Mark Attendance
- [ ] Only for Team Members/Managers
- [ ] Can mark for today/future dates
- [ ] Includes check-in/check-out times
- [ ] Includes notes field

#### Leave/Permission Requests
- [ ] Team Members/Managers can request
- [ ] Directors/PMs can approve/decline
- [ ] Shows status and approver
- [ ] Tracks paid/unpaid leaves

#### Export Functionality
- [ ] Only for Directors/PMs
- [ ] Exports current filtered view
- [ ] Includes all required columns
- [ ] CSV format

## 🎨 UI/UX Improvements

### Visual Indicators
- [ ] Add color-coded badges for status
- [ ] Add icons in calendar view
- [ ] Add warning indicators for unpaid leaves
- [ ] Add progress indicators for paid leave usage

### User Experience
- [ ] Loading states for all async operations
- [ ] Success/error toasts for actions
- [ ] Confirmation dialogs for approve/decline
- [ ] Smooth transitions between views

## 📊 Data Validation

### Attendance Marking
- [ ] Validate check-in time < check-out time
- [ ] Prevent marking past dates (unless admin)
- [ ] Validate required fields

### Leave Requests
- [ ] Validate start date <= end date
- [ ] Validate reason is provided
- [ ] Check for overlapping leave requests

### Permission Requests
- [ ] Validate time ranges
- [ ] Validate reason is provided
- [ ] Check for conflicts with existing attendance

## 🧪 Testing Checklist

### Role-Based Access
- [ ] Test Team Member view (only own data)
- [ ] Test Team Manager view (only own data)
- [ ] Test Director view (all staff)
- [ ] Test Project Manager view (all staff)

### Paid Leave Tracking
- [ ] Test first 2 paid leaves (should be marked as paid)
- [ ] Test 3rd+ paid leave (should be marked as unpaid)
- [ ] Test monthly reset
- [ ] Test leave balance display

### Date Selection
- [ ] Test today's stats remain unchanged
- [ ] Test date range affects only tabs
- [ ] Test date click shows correct data
- [ ] Test calendar updates correctly

### Request Flows
- [ ] Test leave request creation
- [ ] Test permission request creation
- [ ] Test half-day request creation
- [ ] Test approve/decline actions
- [ ] Test status updates

### Export
- [ ] Test CSV export format
- [ ] Test export includes all columns
- [ ] Test export respects filters

## 📝 Documentation

- [ ] Update API documentation
- [ ] Add inline code comments
- [ ] Update user guide (if exists)
- [ ] Document paid leave policy

## 🚀 Deployment Checklist

- [ ] Run database migration in production
- [ ] Verify all API endpoints work
- [ ] Test with different user roles
- [ ] Verify paid leave tracking works correctly
- [ ] Test export functionality
- [ ] Verify calendar view works
- [ ] Test date range filtering
- [ ] Verify today's stats independence

