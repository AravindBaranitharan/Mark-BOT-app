# 📱 GOAT ERP - React Native Mobile App Specification

**Version:** 1.0  
**Last Updated:** December 2024  
**Platform:** React Native (iOS & Android)

---

## Table of Contents

1. [Overview](#overview)
2. [Screen Inventory](#screen-inventory)
3. [Navigation Structure](#navigation-structure)
4. [Feature Permissions (View vs Edit)](#feature-permissions-view-vs-edit)
5. [Push Notification System](#push-notification-system)
6. [Screen-by-Screen Specifications](#screen-by-screen-specifications)
7. [Technical Architecture](#technical-architecture)
8. [API Integration](#api-integration)
9. [Implementation Phases](#implementation-phases)

---

## Overview

### Purpose

The GOAT ERP mobile app provides **on-the-go access** to critical information and essential actions for team members, managers, and directors. The app prioritizes **viewing and quick actions** over complex editing, with full editing capabilities available on the web application.

### Design Philosophy

- **Mobile-First Viewing**: Optimized for quick information access
- **Essential Actions Only**: Mark attendance, update task status, view schedules
- **Push Notifications**: Real-time alerts for important events
- **Offline Capability**: Cache critical data for offline viewing
- **Performance**: Fast loading, smooth navigation

### Target Users

1. **Team Members**: Primary users - need quick access to tasks, attendance, shoots
2. **Team Managers**: Need team overview, attendance tracking, task assignment viewing
3. **Project Managers**: Need project status, team performance, shoot schedules
4. **Directors**: Need high-level overview, quick stats, approvals

---

## Screen Inventory

### Core Screens (Required)

#### 1. **Authentication Screens**

- Login Screen
- Register Screen (optional - can redirect to web)
- Forgot Password Screen (optional - can redirect to web)

#### 2. **Dashboard Screen**

- Role-specific dashboard
- Quick stats cards
- Today's summary
- Today's todo
- Upcoming shoots (next 7 days)
- Pending tasks count

#### 3. **Attendance Screens**

- Today's Attendance (mark attendance, check-in/out)
- Attendance Calendar (monthly view)
- My Attendance History
- Leave Requests (view and create)
- Leave Balance

#### 4. **Tasks & Todos Screens**

- My Tasks (assigned to me)
- Today's Todos
- Task Details
- Update Task Status
- Task Comments (view only)

#### 5. **Calendar & Shoots Screens**

- Calendar View (monthly)
- Today's Shoots
- Upcoming Shoots
- Shoot Details
- Shoot Stages (view only)

#### 6. **Teams Screens**

- My Teams (teams I'm part of)
- Team Details
- Team Members
- Team Shoots
- Team Tasks (view only)

#### 7. **Clients Screens** (View Only)

- Client List
- Client Details
- Client Shoots Timeline
- Client Projects (view only)

#### 8. **Notifications Screen**

- Push notification history
- Notification settings
- Mark as read/unread

#### 9. **Profile Screen**

- User profile
- Settings
- Logout
- About

### Optional Screens (Phase 2)

- Analytics (charts - view only)
- Activity Logs (view only)
- Assets (view only)
- Invoicing (view only - for accountants)

---

## Navigation Structure

### Bottom Tab Navigation (Primary)

The app uses **bottom tab navigation** as the primary navigation method for quick access to core features.

#### Tab Structure

```
┌─────────────────────────────────────┐
│         Header (Role-based)         │
│    [Menu] [Title] [Notifications]   │
├─────────────────────────────────────┤
│                                     │
│         Screen Content              │
│                                     │
│                                     │
├─────────────────────────────────────┤
│ [Home] [Tasks] [Calendar] [Profile] │  ← Bottom Tabs
└─────────────────────────────────────┘
```

#### Tab Icons & Labels

1. **Home Tab** 🏠

   - Icon: Home
   - Label: "Home"
   - Screen: Dashboard
   - Badge: Pending tasks count (if > 0)

2. **Tasks Tab** ✅

   - Icon: CheckSquare / ListTodo
   - Label: "Tasks"
   - Screen: My Tasks / Today's Todos
   - Badge: Pending tasks count (if > 0)

3. **Calendar Tab** 📅

   - Icon: Calendar
   - Label: "Calendar"
   - Screen: Calendar View / Today's Shoots
   - Badge: Today's shoots count (if > 0)

4. **Profile Tab** 👤
   - Icon: User
   - Label: "Profile"
   - Screen: Profile / Settings

#### Additional Navigation

**Drawer/Sidebar Menu** (accessible from header menu icon):

- Dashboard
- Attendance
- My Tasks
- Calendar
- Teams
- Clients (if has access)
- Notifications
- Settings
- Logout

**Stack Navigation** (within each tab):

- List → Detail screens
- Example: Tasks List → Task Detail → Task Comments

---

## Feature Permissions (View vs Edit)

### ✅ **Editable in Mobile App**

#### Attendance

- ✅ Mark today's attendance
- ✅ Check-in / Check-out
- ✅ Create leave request
- ✅ View attendance calendar
- ✅ View attendance history

#### Tasks & Todos

- ✅ Update task status (To Do → In Progress → Completed)
- ✅ Mark todo as completed
- ✅ Add quick comment to task
- ✅ View task details
- ✅ View assigned todos

#### Calendar & Shoots

- ✅ View calendar
- ✅ View shoot details
- ✅ View shoot stages
- ✅ Mark shoot as completed (if assigned)
- ❌ Create new shoot (web only)
- ❌ Edit shoot details (web only)
- ❌ Postpone shoot (web only)

#### Profile

- ✅ Update profile picture
- ✅ Change password
- ✅ Update phone number
- ✅ Notification preferences

### 👁️ **View Only in Mobile App**

#### Teams

- 👁️ View team list
- 👁️ View team details
- 👁️ View team members
- 👁️ View team shoots
- 👁️ View team tasks
- ❌ Create/edit teams (web only)
- ❌ Add/remove members (web only)

#### Clients

- 👁️ View client list
- 👁️ View client details
- 👁️ View client shoots timeline
- 👁️ View client projects
- 👁️ View client videos
- ❌ Create/edit clients (web only)
- ❌ Assign teams (web only)

#### Pipeline

- 👁️ View pipeline board
- 👁️ View task details
- 👁️ View task comments
- ❌ Create tasks (web only)
- ❌ Edit tasks (web only)
- ❌ Drag-and-drop (web only)

#### Analytics

- 👁️ View charts
- 👁️ View reports
- ❌ Generate reports (web only)

#### Invoicing

- 👁️ View invoices (accountants)
- 👁️ View payment status
- ❌ Create invoices (web only)
- ❌ Update payment status (web only)

#### Assets

- 👁️ View asset list
- 👁️ View asset details
- 👁️ Download assets (if permission)
- ❌ Upload assets (web only)
- ❌ Approve assets (web only)

#### Staff Management

- 👁️ View staff list (managers/directors)
- 👁️ View staff details
- ❌ Create/edit staff (web only)

### 🔒 **Web Only Features**

- Create/edit teams
- Create/edit clients
- Create/edit shoots
- Create tasks
- Edit task details (full editing)
- Create invoices
- Upload/manage assets
- Full analytics dashboard
- System settings
- Sidebar customization
- Bulk operations
- Advanced filtering
- Export data

---

## Push Notification System

### Notification Types

#### 1. **Task Assignment Notifications**

**Trigger:** When a task is assigned to a user

**Notification Content:**

```
Title: "New Task Assigned"
Body: "[Task Title] has been assigned to you by [Assigner Name]"
Priority: High
Sound: Default
Badge: +1
```

**Data Payload:**

```json
{
  "type": "task_assigned",
  "taskId": "task_123",
  "taskTitle": "Complete script for Client X",
  "assignerId": "user_456",
  "assignerName": "John Doe",
  "dueDate": "2024-12-15T10:00:00Z",
  "priority": "high"
}
```

**Action:** Tap opens Task Detail screen

#### 2. **Daily Todo Assignment Notifications**

**Trigger:** When a daily todo is assigned to a user

**Notification Content:**

```
Title: "New Todo Assigned"
Body: "[Todo Title] for [Date] - Due: [Time]"
Priority: High
Sound: Default
Badge: +1
```

**Data Payload:**

```json
{
  "type": "todo_assigned",
  "todoId": "todo_123",
  "todoTitle": "Review script for Shoot X",
  "assignerId": "user_456",
  "assignerName": "Jane Smith",
  "date": "2024-12-15T00:00:00Z",
  "shootId": "shoot_789",
  "shootTitle": "Client Y - Product Launch"
}
```

**Action:** Tap opens Todo Detail screen

#### 3. **Shoot Reminder - 30 Minutes Before**

**Trigger:** 30 minutes before shoot start time

**Notification Content:**

```
Title: "Shoot Starting Soon"
Body: "[Shoot Title] starts in 30 minutes at [Location]"
Priority: High
Sound: Alert
Badge: +1
```

**Data Payload:**

```json
{
  "type": "shoot_reminder_30min",
  "shootId": "shoot_123",
  "shootTitle": "Client X - Product Launch",
  "shootDate": "2024-12-15T14:00:00Z",
  "location": "Studio A",
  "clientName": "Client X",
  "teamName": "Alpha Team"
}
```

**Action:** Tap opens Shoot Detail screen

**Conditions:**

- Only send if user is assigned to the shoot's team
- Only send if shoot status is "scheduled"
- Only send once per shoot (not repeated)

#### 4. **Daily Morning Shoot Reminder**

**Trigger:** Every morning at 8:00 AM (user's timezone)

**Notification Content:**

```
Title: "Today's Shoots"
Body: "You have [X] shoot(s) today: [Shoot 1], [Shoot 2]..."
Priority: Medium
Sound: Default
Badge: +1
```

**Data Payload:**

```json
{
  "type": "daily_shoot_reminder",
  "date": "2024-12-15T00:00:00Z",
  "shoots": [
    {
      "shootId": "shoot_123",
      "shootTitle": "Client X - Product Launch",
      "time": "14:00",
      "location": "Studio A"
    },
    {
      "shootId": "shoot_456",
      "shootTitle": "Client Y - Interview",
      "time": "16:00",
      "location": "Office"
    }
  ],
  "count": 2
}
```

**Action:** Tap opens Calendar screen filtered to today

**Conditions:**

- Only send if user has shoots scheduled for today
- Only send if user is assigned to shoot's team
- Only send once per day
- Group multiple shoots in one notification

#### 5. **Task Due Date Reminder**

**Trigger:** 24 hours before task due date, 1 hour before due date

**Notification Content:**

```
Title: "Task Due Soon"
Body: "[Task Title] is due in [X hours/days]"
Priority: High (1 hour before) / Medium (24 hours before)
Sound: Alert (1 hour) / Default (24 hours)
```

**Data Payload:**

```json
{
  "type": "task_due_reminder",
  "taskId": "task_123",
  "taskTitle": "Complete script review",
  "dueDate": "2024-12-15T17:00:00Z",
  "timeRemaining": "1 hour" // or "24 hours"
}
```

**Action:** Tap opens Task Detail screen

#### 6. **Leave Request Status Update**

**Trigger:** When leave request is approved/rejected

**Notification Content:**

```
Title: "Leave Request [Status]"
Body: "Your leave request for [Date Range] has been [approved/rejected]"
Priority: Medium
```

**Data Payload:**

```json
{
  "type": "leave_request_status",
  "leaveRequestId": "leave_123",
  "status": "approved", // or "rejected"
  "startDate": "2024-12-20T00:00:00Z",
  "endDate": "2024-12-22T00:00:00Z",
  "approverName": "John Doe"
}
```

**Action:** Tap opens Leave Requests screen

### Notification Settings

Users can configure notification preferences in Profile → Settings:

- ✅ Enable/disable task assignments
- ✅ Enable/disable todo assignments
- ✅ Enable/disable shoot reminders (30 min)
- ✅ Enable/disable daily morning reminders
- ✅ Enable/disable task due reminders
- ✅ Enable/disable leave request updates
- ✅ Quiet hours (e.g., 10 PM - 7 AM)
- ✅ Sound preferences
- ✅ Badge count preferences

### Notification Implementation

#### Backend (API Routes)

**New API Endpoint:** `/api/notifications/push/register`

```typescript
POST / api / notifications / push / register;
Body: {
  deviceToken: string;
  platform: "ios" | "android";
  timezone: string;
  notificationPreferences: {
    taskAssignments: boolean;
    todoAssignments: boolean;
    shootReminder30min: boolean;
    dailyShootReminder: boolean;
    taskDueReminders: boolean;
    leaveRequestUpdates: boolean;
    quietHoursStart: string; // "22:00"
    quietHoursEnd: string; // "07:00"
  }
}
```

**Database Schema Addition:**

```prisma
model PushNotificationDevice {
  id        String   @id @default(cuid())
  userId    String
  deviceToken String @unique
  platform  String   // "ios" | "android"
  timezone  String
  preferences Json   // Notification preferences
  isActive  Boolean  @default(true)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("push_notification_devices")
}
```

**Notification Service:**

```typescript
// src/lib/notifications/push.ts

import { Expo } from "expo-server-sdk";

export async function sendPushNotification(
  userId: string,
  notification: {
    title: string;
    body: string;
    data: any;
    priority?: "default" | "high";
    sound?: string;
  }
) {
  // 1. Get user's devices
  const devices = await prisma.pushNotificationDevice.findMany({
    where: { userId, isActive: true },
  });

  // 2. Check user's notification preferences
  // 3. Check quiet hours
  // 4. Send via Expo Push Notification service
  // 5. Log notification sent
}
```

**Cron Jobs / Scheduled Tasks:**

1. **Shoot Reminder (30 min before):**

   - Run every 5 minutes
   - Query shoots starting in 30-35 minutes
   - Send notifications to assigned team members

2. **Daily Morning Reminder:**

   - Run daily at 8:00 AM (per user timezone)
   - Query today's shoots for each user
   - Send grouped notification

3. **Task Due Reminders:**
   - Run every hour
   - Query tasks due in next 24 hours / 1 hour
   - Send notifications

#### Frontend (React Native)

**Libraries:**

- `expo-notifications` - Push notification handling
- `expo-device` - Device information
- `@react-native-async-storage/async-storage` - Local storage

**Implementation:**

```typescript
// Register for push notifications
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";

async function registerForPushNotifications() {
  if (!Device.isDevice) {
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== "granted") {
    return null;
  }

  const token = (await Notifications.getExpoPushTokenAsync()).data;

  // Send token to backend
  await fetch("/api/notifications/push/register", {
    method: "POST",
    body: JSON.stringify({
      deviceToken: token,
      platform: Platform.OS,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  });

  return token;
}

// Handle notification received
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

// Listen for notifications
useEffect(() => {
  const subscription = Notifications.addNotificationReceivedListener(
    (notification) => {
      const data = notification.request.content.data;

      // Navigate based on notification type
      if (data.type === "task_assigned") {
        navigation.navigate("TaskDetail", { taskId: data.taskId });
      } else if (data.type === "shoot_reminder_30min") {
        navigation.navigate("ShootDetail", { shootId: data.shootId });
      }
      // ... etc
    }
  );

  return () => subscription.remove();
}, []);
```

---

## Screen-by-Screen Specifications

### 1. **Login Screen**

**Layout:**

```
┌─────────────────────────┐
│      [Logo/App Name]    │
│                         │
│   [Email Input]         │
│   [Password Input]      │
│   [Show/Hide Password]  │
│                         │
│   [Login Button]        │
│                         │
│   [Forgot Password?]    │
│   [Register Link]       │
└─────────────────────────┘
```

**Features:**

- Email/password input
- Show/hide password toggle
- Remember me checkbox
- Forgot password link (opens web)
- Register link (opens web or in-app)
- Loading state during login
- Error message display

**API:** `POST /api/auth/[...nextauth]`

---

### 2. **Dashboard Screen**

**Layout:**

```
┌─────────────────────────┐
│ [Menu] Dashboard [Bell]  │
├─────────────────────────┤
│                         │
│  [Quick Stats Cards]    │
│  ┌─────┐ ┌─────┐        │
│  │ 12  │ │  5  │        │
│  │Tasks│ │Shoots│        │
│  └─────┘ └─────┘        │
│                         │
│  Today's Summary        │
│  ┌─────────────────┐   │
│  │ ✓ Attendance    │   │
│  │ ⏰ 2 Tasks Due   │   │
│  │ 📅 1 Shoot      │   │
│  └─────────────────┘   │
│                         │
│  Upcoming Shoots (7d)   │
│  ┌─────────────────┐   │
│  │ 📅 Dec 15, 2 PM │   │
│  │ Client X Shoot  │   │
│  └─────────────────┘   │
│                         │
└─────────────────────────┘
```

**Features:**

- Role-specific stats
- Quick action buttons
- Today's summary
- Upcoming shoots (next 7 days)
- Pull to refresh
- Tap stat card → navigate to detail screen

**API:**

- `GET /api/dashboard/stats`
- `GET /api/shoots?startDate=...&endDate=...`

---

### 3. **Today's Attendance Screen**

**Layout:**

```
┌─────────────────────────┐
│ [←] Today's Attendance  │
├─────────────────────────┤
│                         │
│  Current Status         │
│  ┌─────────────────┐   │
│  │ 🟢 Present      │   │
│  │ Check-in: 9:00  │   │
│  │ Check-out: -    │   │
│  └─────────────────┘   │
│                         │
│  [Check Out Button]     │
│                         │
│  Quick Actions          │
│  [Mark Leave]           │
│  [Work From Home]        │
│                         │
│  This Month             │
│  [Calendar View]         │
│                         │
└─────────────────────────┘
```

**Features:**

- Show current attendance status
- Check-in/check-out buttons
- Quick mark attendance (Present/Absent/Leave/WFH)
- Monthly calendar view
- Color-coded dates
- Tap date → view details

**API:**

- `GET /api/attendance?startDate=...&endDate=...`
- `POST /api/attendance` (mark attendance)

---

### 4. **My Tasks Screen**

**Layout:**

```
┌─────────────────────────┐
│ [Menu] My Tasks [Filter]│
├─────────────────────────┤
│                         │
│  [All] [Pending] [Done] │  ← Tabs
│                         │
│  Task List              │
│  ┌─────────────────┐   │
│  │ ⚠️ High Priority │   │
│  │ Complete Script  │   │
│  │ Due: Dec 15      │   │
│  │ [In Progress]    │   │
│  └─────────────────┘   │
│                         │
│  ┌─────────────────┐   │
│  │ 📝 Medium       │   │
│  │ Review Video    │   │
│  │ Due: Dec 16      │   │
│  │ [To Do]         │   │
│  └─────────────────┘   │
│                         │
└─────────────────────────┘
```

**Features:**

- Filter by status (All/Pending/In Progress/Completed)
- Sort by due date / priority
- Swipe actions (mark complete, view details)
- Pull to refresh
- Badge count on tab
- Tap task → Task Detail screen

**API:**

- `GET /api/tasks?assigneeId=...`
- `PATCH /api/tasks/[id]` (update status)

---

### 5. **Task Detail Screen**

**Layout:**

```
┌─────────────────────────┐
│ [←] Task Details        │
├─────────────────────────┤
│                         │
│  Complete Script        │
│  ───────────────────    │
│                         │
│  Status: [In Progress ▼]│
│  Priority: ⚠️ High      │
│  Due: Dec 15, 5:00 PM   │
│  Assignee: You          │
│                         │
│  Description            │
│  Complete the script...  │
│                         │
│  Comments (3)           │
│  ┌─────────────────┐   │
│  │ John: Looks good│   │
│  └─────────────────┘   │
│                         │
│  [Add Comment]          │
│  [Update Status]        │
│                         │
└─────────────────────────┘
```

**Features:**

- View full task details
- Update status (dropdown)
- View comments (read-only)
- Add quick comment
- View assignee
- View due date with countdown
- Mark as complete button

**API:**

- `GET /api/tasks/[id]`
- `PATCH /api/tasks/[id]`
- `POST /api/tasks/[id]/comments` (if implemented)

---

### 6. **Calendar Screen**

**Layout:**

```
┌─────────────────────────┐
│ [Menu] Calendar [Today] │
├─────────────────────────┤
│                         │
│  [← Dec 2024 →]         │
│                         │
│  [Calendar Grid]        │
│  S  M  T  W  T  F  S    │
│  1  2  3  4  5  6  7    │
│  8  9 10 11 12 13 14    │
│ 15 16 17 18 19 20 21    │
│ 22 23 24 25 26 27 28    │
│                         │
│  Today's Events         │
│  ┌─────────────────┐   │
│  │ 📅 2:00 PM      │   │
│  │ Client X Shoot   │   │
│  │ Location: Studio│   │
│  └─────────────────┘   │
│                         │
└─────────────────────────┘
```

**Features:**

- Monthly calendar view
- Color-coded by team
- Tap date → show events for that day
- Today button (jump to today)
- Swipe left/right to change months
- Upcoming events list
- Badge count on dates with events

**API:**

- `GET /api/shoots?startDate=...&endDate=...`

---

### 7. **Shoot Detail Screen**

**Layout:**

```
┌─────────────────────────┐
│ [←] Shoot Details       │
├─────────────────────────┤
│                         │
│  Client X - Launch      │
│  ───────────────────    │
│                         │
│  📅 Dec 15, 2024        │
│  ⏰ 2:00 PM - 5:00 PM   │
│  📍 Studio A            │
│  👥 Alpha Team          │
│                         │
│  Status: Scheduled      │
│                         │
│  Stages                 │
│  ✓ Topic                │
│  ✓ Script               │
│  → Shoot (Current)      │
│  ○ Edit                 │
│                         │
│  Notes                  │
│  Bring camera equipment │
│                         │
│  [Mark Complete]        │
│                         │
└─────────────────────────┘
```

**Features:**

- View shoot details
- View shoot stages (read-only)
- View team members
- View location with map link
- Mark as completed (if assigned)
- View notes
- View client info

**API:**

- `GET /api/shoots/[id]`
- `PATCH /api/shoots/[id]/status` (mark complete)

---

### 8. **Teams Screen**

**Layout:**

```
┌─────────────────────────┐
│ [Menu] My Teams         │
├─────────────────────────┤
│                         │
│  Team List              │
│  ┌─────────────────┐   │
│  │ 🎬 Alpha Team   │   │
│  │ 5 members        │   │
│  │ 3 active shoots  │   │
│  └─────────────────┘   │
│                         │
│  ┌─────────────────┐   │
│  │ 🎥 Beta Team    │   │
│  │ 3 members        │   │
│  │ 1 active shoot  │   │
│  └─────────────────┘   │
│                         │
└─────────────────────────┘
```

**Features:**

- List teams user is part of
- Team stats (members, shoots)
- Tap team → Team Detail screen
- Pull to refresh

**API:**

- `GET /api/teams` (filtered by user membership)

---

### 9. **Team Detail Screen**

**Layout:**

```
┌─────────────────────────┐
│ [←] Alpha Team          │
├─────────────────────────┤
│                         │
│  [Overview] [Shoots]    │  ← Tabs
│                         │
│  Members (5)            │
│  ┌─────────────────┐   │
│  │ 👤 John Doe     │   │
│  │ Manager         │   │
│  └─────────────────┘   │
│                         │
│  Upcoming Shoots        │
│  ┌─────────────────┐   │
│  │ Dec 15, 2 PM    │   │
│  │ Client X Shoot   │   │
│  └─────────────────┘   │
│                         │
└─────────────────────────┘
```

**Features:**

- Team overview
- Team members list
- Team shoots (upcoming)
- Team tasks (view only)
- Swipe between tabs

**API:**

- `GET /api/teams/[id]`

---

### 10. **Profile Screen**

**Layout:**

```
┌─────────────────────────┐
│ [Menu] Profile          │
├─────────────────────────┤
│                         │
│      [Avatar]           │
│      John Doe           │
│      Team Member        │
│                         │
│  Personal Info          │
│  Email: john@...        │
│  Phone: +1 234...       │
│                         │
│  Settings               │
│  [Notifications] →       │
│  [Change Password] →    │
│  [About] →              │
│                         │
│  [Logout]               │
│                         │
└─────────────────────────┘
```

**Features:**

- View profile info
- Update avatar
- Update phone number
- Change password
- Notification settings
- About/Help
- Logout

**API:**

- `GET /api/user`
- `PATCH /api/user`
- `POST /api/auth/change-password`

---

### 11. **Notifications Screen**

**Layout:**

```
┌─────────────────────────┐
│ [←] Notifications       │
├─────────────────────────┤
│                         │
│  [All] [Unread]         │  ← Tabs
│                         │
│  ┌─────────────────┐   │
│  │ 🔔 New Task     │   │
│  │ Complete script │   │
│  │ 2 hours ago     │   │
│  └─────────────────┘   │
│                         │
│  ┌─────────────────┐   │
│  │ 📅 Shoot Soon   │   │
│  │ Client X Shoot  │   │
│  │ 30 min ago      │   │
│  └─────────────────┘   │
│                         │
└─────────────────────────┘
```

**Features:**

- List all notifications
- Filter by unread
- Mark as read/unread
- Tap notification → navigate to related screen
- Pull to refresh
- Clear all button

**API:**

- `GET /api/notifications`
- `PATCH /api/notifications/[id]` (mark as read)

---

## Technical Architecture

### Technology Stack

**Framework:**

- React Native (Expo) - Cross-platform development
- TypeScript - Type safety
- React Navigation - Navigation library

**State Management:**

- React Context API - Global state
- React Query / SWR - Data fetching & caching
- AsyncStorage - Local storage

**UI Libraries:**

- React Native Paper - Material Design components
- React Native Elements - UI components
- React Native Vector Icons - Icons

**Push Notifications:**

- Expo Notifications - Push notification handling
- Expo Push Notification Service - Backend service

**Networking:**

- Axios / Fetch - HTTP requests
- React Query - Data fetching with caching

### Project Structure

```
mobile-app/
├── src/
│   ├── screens/
│   │   ├── auth/
│   │   │   ├── LoginScreen.tsx
│   │   │   └── RegisterScreen.tsx
│   │   ├── dashboard/
│   │   │   └── DashboardScreen.tsx
│   │   ├── attendance/
│   │   │   ├── AttendanceScreen.tsx
│   │   │   └── AttendanceCalendarScreen.tsx
│   │   ├── tasks/
│   │   │   ├── TasksScreen.tsx
│   │   │   └── TaskDetailScreen.tsx
│   │   ├── calendar/
│   │   │   ├── CalendarScreen.tsx
│   │   │   └── ShootDetailScreen.tsx
│   │   ├── teams/
│   │   │   ├── TeamsScreen.tsx
│   │   │   └── TeamDetailScreen.tsx
│   │   └── profile/
│   │       └── ProfileScreen.tsx
│   ├── components/
│   │   ├── common/
│   │   ├── cards/
│   │   └── forms/
│   ├── navigation/
│   │   ├── AppNavigator.tsx
│   │   ├── BottomTabNavigator.tsx
│   │   └── StackNavigator.tsx
│   ├── services/
│   │   ├── api.ts
│   │   ├── auth.ts
│   │   └── notifications.ts
│   ├── hooks/
│   │   ├── useAuth.ts
│   │   ├── useTasks.ts
│   │   └── useNotifications.ts
│   ├── context/
│   │   ├── AuthContext.tsx
│   │   └── AppContext.tsx
│   ├── utils/
│   │   ├── storage.ts
│   │   └── date.ts
│   └── types/
│       └── index.ts
├── app.json
├── package.json
└── tsconfig.json
```

### API Integration

**Base URL Configuration:**

```typescript
// src/services/api.ts
const API_BASE_URL = __DEV__
  ? "http://localhost:3000/api"
  : "https://your-production-url.com/api";

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Add auth token to requests
api.interceptors.request.use((config) => {
  const token = AsyncStorage.getItem("authToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});
```

**Data Fetching with React Query:**

```typescript
// src/hooks/useTasks.ts
import { useQuery, useMutation } from "react-query";

export function useTasks(userId: string) {
  return useQuery(
    ["tasks", userId],
    () => api.get(`/tasks?assigneeId=${userId}`).then((res) => res.data),
    {
      staleTime: 30000, // 30 seconds
      cacheTime: 300000, // 5 minutes
    }
  );
}

export function useUpdateTaskStatus() {
  return useMutation(
    ({ taskId, status }: { taskId: string; status: string }) =>
      api.patch(`/tasks/${taskId}`, { status }),
    {
      onSuccess: () => {
        // Invalidate tasks query to refetch
        queryClient.invalidateQueries("tasks");
      },
    }
  );
}
```

### Offline Support

**Caching Strategy:**

- Cache critical data (tasks, shoots, attendance) locally
- Show cached data when offline
- Sync when connection restored
- Show offline indicator

**Implementation:**

```typescript
// src/utils/offline.ts
import AsyncStorage from "@react-native-async-storage/async-storage";

export async function cacheData(key: string, data: any) {
  await AsyncStorage.setItem(key, JSON.stringify(data));
}

export async function getCachedData(key: string) {
  const data = await AsyncStorage.getItem(key);
  return data ? JSON.parse(data) : null;
}
```

---

## Implementation Phases

### Phase 1: Core Features (MVP)

**Timeline: 4-6 weeks**

1. **Authentication**

   - Login screen
   - Session management
   - Token storage

2. **Dashboard**

   - Basic dashboard
   - Quick stats
   - Today's summary

3. **Attendance**

   - Mark attendance
   - Check-in/out
   - View calendar

4. **Tasks**

   - View tasks
   - Update status
   - Task details

5. **Basic Navigation**
   - Bottom tabs
   - Stack navigation

**Deliverables:**

- Working app with core features
- Basic UI/UX
- API integration

---

### Phase 2: Enhanced Features

**Timeline: 3-4 weeks**

1. **Calendar & Shoots**

   - Calendar view
   - Shoot details
   - Shoot reminders

2. **Teams**

   - Team list
   - Team details
   - Team members

3. **Push Notifications**

   - Task assignment notifications
   - Todo assignment notifications
   - Shoot reminders (30 min)
   - Daily morning reminders

4. **Profile & Settings**
   - Profile screen
   - Notification settings
   - Change password

**Deliverables:**

- Complete feature set
- Push notifications working
- Settings configured

---

### Phase 3: Polish & Optimization

**Timeline: 2-3 weeks**

1. **UI/UX Improvements**

   - Animations
   - Loading states
   - Error handling
   - Empty states

2. **Performance**

   - Image optimization
   - List virtualization
   - Caching improvements

3. **Testing**

   - Unit tests
   - Integration tests
   - E2E tests

4. **Documentation**
   - User guide
   - Developer docs
   - API documentation

**Deliverables:**

- Production-ready app
- Test coverage
- Documentation

---

## API Endpoints Summary

### Authentication

- `POST /api/auth/[...nextauth]` - Login
- `POST /api/auth/register` - Register
- `POST /api/auth/change-password` - Change password

### Dashboard

- `GET /api/dashboard/stats` - Dashboard statistics

### Attendance

- `GET /api/attendance` - Get attendance records
- `POST /api/attendance` - Mark attendance
- `GET /api/attendance/stats` - Attendance statistics

### Tasks

- `GET /api/tasks` - Get tasks
- `GET /api/tasks/[id]` - Get task details
- `PATCH /api/tasks/[id]` - Update task

### Todos

- `GET /api/daily-todos` - Get todos
- `GET /api/daily-todos/[id]` - Get todo details
- `PATCH /api/daily-todos/[id]` - Update todo status

### Shoots

- `GET /api/shoots` - Get shoots
- `GET /api/shoots/[id]` - Get shoot details
- `PATCH /api/shoots/[id]/status` - Update shoot status

### Teams

- `GET /api/teams` - Get teams
- `GET /api/teams/[id]` - Get team details

### Notifications

- `GET /api/notifications` - Get notifications
- `PATCH /api/notifications/[id]` - Mark as read
- `POST /api/notifications/push/register` - Register device

---

## Key Considerations

### Security

- Store auth tokens securely (Keychain/Keystore)
- Use HTTPS for all API calls
- Validate all user inputs
- Implement rate limiting

### Performance

- Implement pagination for lists
- Use image caching
- Optimize bundle size
- Lazy load screens

### User Experience

- Show loading states
- Handle errors gracefully
- Provide offline indicators
- Smooth animations
- Intuitive navigation

### Testing

- Unit tests for utilities
- Integration tests for API calls
- E2E tests for critical flows
- Test on real devices

---

**This specification provides a comprehensive guide for building the GOAT ERP mobile app. Use it as a reference during development and update it as features evolve.**
