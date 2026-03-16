# 📱 GOAT ERP - Mobile App Development Plan

**Version:** 1.0  
**Last Updated:** December 2024  
**Platform:** React Native (Expo)  
**Target:** iOS & Android

---

## Table of Contents

1. [Overview](#overview)
2. [Tech Stack](#tech-stack)
3. [Project Structure](#project-structure)
4. [Development Phases](#development-phases)
5. [Core Features by Phase](#core-features-by-phase)
6. [Role-Based Access Control](#role-based-access-control)
7. [Navigation Structure](#navigation-structure)
8. [State Management](#state-management)
9. [Offline Support](#offline-support)
10. [Push Notifications](#push-notifications)
11. [Real-Time Updates](#real-time-updates)
12. [Testing Strategy](#testing-strategy)
13. [Deployment Plan](#deployment-plan)

---

## Overview

### Purpose

The GOAT ERP mobile app provides on-the-go access to critical information and essential actions for all user roles. The app prioritizes viewing and quick actions, with full editing capabilities available on the web application.

### Design Philosophy

- **Mobile-First Viewing**: Optimized for quick information access
- **Essential Actions Only**: Mark attendance, update task status, view schedules
- **Push Notifications**: Real-time alerts for important events
- **Offline Capability**: Cache critical data for offline viewing
- **Performance**: Fast loading, smooth navigation
- **Modern & Minimal**: Clean UI that complements the web app

### Target Users (Priority Order)

1. **Team Members** (Highest Priority)

   - Mark attendance
   - View and update tasks/todos
   - View calendar and shoots
   - View dashboard

2. **Team Managers**

   - All Team Member features
   - View team details
   - View team clients
   - Assign tasks
   - View shoot details

3. **Project Managers**

   - All Team Manager features
   - View all teams
   - View all projects

4. **Directors**

   - Full access to all features
   - View all teams, clients, projects
   - View analytics and reports

5. **Accountants**

   - View invoices
   - View financial data
   - View attendance data

6. **Clients**
   - View assigned projects
   - View shoots timeline
   - View deliverables

---

## Tech Stack

### Core Framework

- **React Native**: 0.74+
- **Expo SDK**: 51+
- **TypeScript**: 5.0+

### Navigation

- **@react-navigation/native**: 6.1+
- **@react-navigation/bottom-tabs**: Bottom tab navigation
- **@react-navigation/stack**: Stack navigation for detail screens

### State Management

- **Redux Toolkit**: 2.0+ (Recommended)
- **@reduxjs/toolkit**: Core Redux utilities
- **react-redux**: React bindings

### Forms & Validation

- **react-hook-form**: 7.48+
- **zod**: 3.22+ (Schema validation)
- **@hookform/resolvers**: Zod resolver

### API & Networking

- **axios**: 1.6+ (HTTP client)
- **@tanstack/react-query**: 5.0+ (Data fetching & caching)

### Offline Support

- **@react-native-async-storage/async-storage**: 1.21+ (Local storage)
- **redux-persist**: 6.0+ (State persistence)
- **@react-native-community/netinfo**: 11.0+ (Network status)

### Push Notifications

- **expo-notifications**: 0.27+
- **expo-device**: 5.0+
- **Firebase Cloud Messaging (FCM)**: For Android
- **Apple Push Notification Service (APNS)**: For iOS

### Real-Time Updates

- **EventSource (polyfill)**: For Server-Sent Events (SSE)
- **@react-native-community/netinfo**: Network status monitoring

### UI Components

- **react-native-paper**: 5.11+ (Material Design components)
- **react-native-vector-icons**: 10.0+ (Icons)
- **react-native-reanimated**: 3.6+ (Animations)
- **react-native-gesture-handler**: 2.14+ (Gestures)

### Utilities

- **date-fns**: 3.0+ (Date formatting)
- **react-native-safe-area-context**: 4.8+ (Safe area handling)
- **react-native-screens**: 3.29+ (Native screen optimization)

### Analytics

- **@react-native-firebase/analytics**: 19.0+ (Google Analytics)
- **expo-tracking-transparency**: 4.0+ (iOS tracking permission)

### Development Tools

- **eslint**: Code linting
- **prettier**: Code formatting
- **jest**: Unit testing
- **@testing-library/react-native**: Component testing
- **detox**: E2E testing (optional)

---

## Project Structure

```
goat-erp-mobile/
├── app/                          # Expo Router (if using file-based routing)
│   ├── (auth)/                   # Auth stack
│   │   ├── login.tsx
│   │   └── onboarding.tsx
│   ├── (tabs)/                   # Main app tabs
│   │   ├── index.tsx            # Home/Dashboard
│   │   ├── teams.tsx
│   │   ├── calendar.tsx
│   │   ├── attendance.tsx
│   │   └── profile.tsx
│   └── _layout.tsx
├── src/
│   ├── components/              # Reusable components
│   │   ├── common/
│   │   │   ├── Button.tsx
│   │   │   ├── Card.tsx
│   │   │   ├── Input.tsx
│   │   │   ├── Loading.tsx
│   │   │   └── ErrorBoundary.tsx
│   │   ├── dashboard/
│   │   │   ├── DashboardCard.tsx
│   │   │   ├── StatsCard.tsx
│   │   │   └── TodayTodosCard.tsx
│   │   ├── tasks/
│   │   │   ├── TaskCard.tsx
│   │   │   ├── TaskList.tsx
│   │   │   └── TaskDetail.tsx
│   │   ├── attendance/
│   │   │   ├── AttendanceCard.tsx
│   │   │   ├── AttendanceCalendar.tsx
│   │   │   └── MarkAttendanceDialog.tsx
│   │   └── calendar/
│   │       ├── CalendarView.tsx
│   │       └── ShootCard.tsx
│   ├── screens/                 # Screen components
│   │   ├── auth/
│   │   │   ├── LoginScreen.tsx
│   │   │   └── OnboardingScreen.tsx
│   │   ├── dashboard/
│   │   │   └── DashboardScreen.tsx
│   │   ├── tasks/
│   │   │   ├── TasksScreen.tsx
│   │   │   └── TaskDetailScreen.tsx
│   │   ├── attendance/
│   │   │   ├── AttendanceScreen.tsx
│   │   │   └── AttendanceHistoryScreen.tsx
│   │   ├── calendar/
│   │   │   ├── CalendarScreen.tsx
│   │   │   └── ShootDetailScreen.tsx
│   │   ├── teams/
│   │   │   ├── TeamsScreen.tsx
│   │   │   └── TeamDetailScreen.tsx
│   │   └── profile/
│   │       └── ProfileScreen.tsx
│   ├── navigation/              # Navigation configuration
│   │   ├── AppNavigator.tsx
│   │   ├── AuthNavigator.tsx
│   │   └── TabNavigator.tsx
│   ├── store/                   # Redux store
│   │   ├── index.ts
│   │   ├── slices/
│   │   │   ├── authSlice.ts
│   │   │   ├── tasksSlice.ts
│   │   │   ├── attendanceSlice.ts
│   │   │   ├── dashboardSlice.ts
│   │   │   ├── calendarSlice.ts
│   │   │   └── notificationsSlice.ts
│   │   └── middleware/
│   │       ├── apiMiddleware.ts
│   │       └── offlineMiddleware.ts
│   ├── services/                # API services
│   │   ├── api/
│   │   │   ├── client.ts        # Axios instance with interceptors
│   │   │   ├── auth.ts
│   │   │   ├── tasks.ts
│   │   │   ├── attendance.ts
│   │   │   ├── dashboard.ts
│   │   │   ├── calendar.ts
│   │   │   └── teams.ts
│   │   ├── sse/
│   │   │   └── sseClient.ts     # SSE connection manager
│   │   ├── notifications/
│   │   │   └── pushNotifications.ts
│   │   └── storage/
│   │       └── storage.ts       # AsyncStorage wrapper
│   ├── hooks/                   # Custom hooks
│   │   ├── useAuth.ts
│   │   ├── useTasks.ts
│   │   ├── useAttendance.ts
│   │   ├── useSSE.ts
│   │   └── useOffline.ts
│   ├── utils/                   # Utility functions
│   │   ├── constants.ts
│   │   ├── helpers.ts
│   │   ├── validators.ts
│   │   └── formatters.ts
│   ├── types/                   # TypeScript types
│   │   ├── auth.ts
│   │   ├── tasks.ts
│   │   ├── attendance.ts
│   │   ├── dashboard.ts
│   │   └── api.ts
│   └── theme/                   # Theme configuration
│       ├── colors.ts
│       ├── typography.ts
│       └── spacing.ts
├── assets/                      # Images, fonts, etc.
│   ├── images/
│   ├── fonts/
│   └── icons/
├── __tests__/                   # Test files
├── .env.example
├── app.json
├── package.json
├── tsconfig.json
└── README.md
```

---

## Development Phases

### Phase 1: Foundation & Authentication (Week 1-2)

**Goal**: Set up project, authentication, and basic navigation

**Tasks**:

1. Initialize Expo project with TypeScript
2. Set up Redux store with persistence
3. Configure navigation (Auth + Main tabs)
4. Create authentication screens (Login, Onboarding)
5. Implement JWT token storage and auto-login
6. Set up API client with interceptors
7. Implement request tracking (X-Platform header)
8. Create theme system matching web app colors
9. Set up basic error handling and loading states

**Deliverables**:

- ✅ Working login flow
- ✅ Onboarding screens for first-time users
- ✅ Auto-login functionality
- ✅ Basic navigation structure
- ✅ API client with authentication

**API Endpoints Needed**:

- `POST /api/auth/mobile/login`
- `GET /api/mobile/dashboard/stats` (basic)

---

### Phase 2: Dashboard & Tasks (Week 3-4)

**Goal**: Implement dashboard and task management

**Tasks**:

1. Create role-specific dashboard screens
2. Implement dashboard stats API integration
3. Create task list and detail screens
4. Implement task status updates (TODO → IN_PROGRESS → COMPLETED)
5. Create daily todos view
6. Implement task creation (for Team Managers+)
7. Add pull-to-refresh
8. Implement pagination for task lists
9. Add skeleton loaders
10. Implement offline caching for tasks

**Deliverables**:

- ✅ Role-specific dashboards
- ✅ Task list with filtering
- ✅ Task detail screen
- ✅ Task status updates
- ✅ Daily todos view
- ✅ Task creation (for authorized roles)

**API Endpoints Needed**:

- `GET /api/mobile/dashboard/stats` (full)
- `GET /api/mobile/tasks` (with pagination)
- `GET /api/mobile/tasks/:id`
- `POST /api/mobile/tasks`
- `PATCH /api/mobile/tasks/:id`
- `GET /api/mobile/daily-todos` (with pagination)
- `POST /api/mobile/daily-todos`
- `PATCH /api/mobile/daily-todos/:id`

---

### Phase 3: Attendance (Week 5)

**Goal**: Implement attendance marking and viewing

**Tasks**:

1. Create attendance marking screen
2. Implement check-in/check-out functionality
3. Create attendance calendar view
4. Implement attendance history
5. Add leave request creation
6. Implement attendance stats display
7. Add offline support for attendance marking (queue actions)

**Deliverables**:

- ✅ Mark attendance screen
- ✅ Check-in/check-out
- ✅ Attendance calendar
- ✅ Attendance history
- ✅ Leave request creation

**API Endpoints Needed**:

- `GET /api/mobile/attendance`
- `POST /api/mobile/attendance`
- `PATCH /api/mobile/attendance/:id`
- `GET /api/mobile/leave-requests`
- `POST /api/mobile/leave-requests`

---

### Phase 4: Calendar & Shoots (Week 6)

**Goal**: Implement calendar view and shoot details

**Tasks**:

1. Create calendar screen with month view
2. Implement shoot list (today, upcoming)
3. Create shoot detail screen
4. Add shoot stage viewing
5. Implement calendar event filtering
6. Add team color coding for shoots

**Deliverables**:

- ✅ Calendar month view
- ✅ Today's shoots list
- ✅ Upcoming shoots list
- ✅ Shoot detail screen
- ✅ Shoot stages view

**API Endpoints Needed**:

- `GET /api/mobile/calendar` (with date range)
- `GET /api/mobile/shoots` (with pagination)
- `GET /api/mobile/shoots/:id`

---

### Phase 5: Teams (Week 7)

**Goal**: Implement team viewing and management

**Tasks**:

1. Create teams list screen (role-based)
2. Implement team detail screen
3. Add team members view
4. Create team clients view
5. Implement team tasks view
6. Add team shoot timeline

**Deliverables**:

- ✅ Teams list (role-based filtering)
- ✅ Team detail screen
- ✅ Team members list
- ✅ Team clients list
- ✅ Team tasks view

**API Endpoints Needed**:

- `GET /api/mobile/teams` (with role-based filtering)
- `GET /api/mobile/teams/:id`
- `GET /api/mobile/teams/:id/members`
- `GET /api/mobile/teams/:id/clients`
- `GET /api/mobile/teams/:id/tasks`

---

### Phase 6: Notifications & Real-Time (Week 8)

**Goal**: Implement push notifications and real-time updates

**Tasks**:

1. Set up FCM for Android
2. Set up APNS for iOS
3. Implement push notification handling
4. Create notification list screen
5. Implement SSE connection for real-time updates
6. Add notification badge on tab bar
7. Implement notification settings
8. Add toast notifications for in-app events

**Deliverables**:

- ✅ Push notification setup
- ✅ Notification list screen
- ✅ Real-time task updates via SSE
- ✅ Real-time attendance updates
- ✅ Notification badge

**API Endpoints Needed**:

- `POST /api/mobile/notifications/register-device`
- `GET /api/mobile/notifications` (with pagination)
- `PATCH /api/mobile/notifications/:id/read`
- `GET /api/mobile/notifications/stream` (SSE)

---

### Phase 7: Profile & Settings (Week 9)

**Goal**: Implement profile and settings screens

**Tasks**:

1. Create profile screen
2. Implement profile picture update
3. Add change password functionality
4. Create settings screen
5. Implement notification preferences
6. Add logout functionality
7. Implement app version display

**Deliverables**:

- ✅ Profile screen
- ✅ Profile picture update
- ✅ Change password
- ✅ Settings screen
- ✅ Notification preferences

**API Endpoints Needed**:

- `GET /api/mobile/user/profile`
- `PATCH /api/mobile/user/profile`
- `POST /api/mobile/user/change-password`
- `POST /api/mobile/user/avatar`

---

### Phase 8: Polish & Testing (Week 10)

**Goal**: Polish UI, add error handling, and testing

**Tasks**:

1. Add retry buttons for failed requests
2. Implement offline indicators
3. Add error boundaries
4. Implement comprehensive error handling
5. Add loading skeletons everywhere
6. Optimize images and assets
7. Write unit tests for critical functions
8. Write integration tests for key flows
9. Performance optimization
10. Accessibility improvements

**Deliverables**:

- ✅ Comprehensive error handling
- ✅ Offline support with queue
- ✅ Loading states everywhere
- ✅ Unit tests
- ✅ Integration tests
- ✅ Performance optimized

---

## Core Features by Phase

### MVP Features (Phase 1-4)

1. **Authentication**

   - Login with email/password
   - Onboarding screens
   - Auto-login
   - JWT token management

2. **Dashboard**

   - Role-specific dashboard
   - Today's todos
   - Attendance summary
   - Quick stats

3. **Tasks & Todos**

   - View tasks assigned to me
   - View daily todos
   - Update task status
   - Create todos (Team Managers+)
   - Task details

4. **Attendance**

   - Mark attendance
   - Check-in/check-out
   - View attendance calendar
   - View attendance history
   - Create leave requests

5. **Calendar & Shoots**
   - View calendar (month view)
   - View today's shoots
   - View upcoming shoots
   - View shoot details
   - View shoot stages

### Phase 5-6 Features

6. **Teams**

   - View teams (role-based)
   - View team details
   - View team members
   - View team clients
   - View team tasks

7. **Notifications**
   - Push notifications
   - In-app notifications
   - Notification list
   - Mark as read
   - Real-time updates via SSE

### Phase 7-8 Features

8. **Profile & Settings**

   - View profile
   - Update profile picture
   - Change password
   - Notification preferences
   - Logout

9. **Polish**
   - Offline support
   - Error handling
   - Loading states
   - Performance optimization
   - Testing

---

## Role-Based Access Control

### Team Member

**Can View**:

- Own dashboard
- Own tasks and todos
- Own attendance
- Own calendar
- Own team (read-only)
- Own profile

**Can Do**:

- Mark own attendance
- Update own task status
- Create leave requests
- View shoots assigned to them

**Cannot Do**:

- Create tasks
- Assign tasks
- View other team members' data
- Edit shoots

### Team Manager

**Can View**:

- Team dashboard
- Team tasks
- Team attendance
- Team calendar
- Team members
- Team clients
- Team shoots

**Can Do**:

- All Team Member actions
- Assign tasks to team members
- View team details
- View shoot details

**Cannot Do**:

- Create shoots
- Edit shoots
- View other teams

### Project Manager

**Can View**:

- All teams
- All projects
- All clients
- All shoots

**Can Do**:

- All Team Manager actions
- View all teams
- View all projects

**Cannot Do**:

- Create shoots
- Edit shoots
- Delete teams

### Director

**Can View**:

- Everything

**Can Do**:

- All actions
- View all data
- Full access

### Accountant

**Can View**:

- Financial dashboard
- Invoices
- Attendance data (all users)

**Can Do**:

- View invoices
- View financial reports
- View attendance data

### Client

**Can View**:

- Own projects
- Own shoots timeline
- Own deliverables

**Can Do**:

- View assigned projects
- View shoots timeline

---

## Navigation Structure

### Bottom Tab Navigation

```
┌─────────────────────────────────────┐
│  [Menu]  Dashboard  [🔔 Notifications] │  ← Header
├─────────────────────────────────────┤
│                                     │
│         Screen Content              │
│                                     │
│                                     │
├─────────────────────────────────────┤
│ [Home] [Teams] [Calendar] [Attendance] [Profile] │  ← Bottom Tabs
└─────────────────────────────────────┘
```

### Tab Structure

1. **Home Tab** 🏠

   - Icon: Home
   - Label: "Home"
   - Screen: Dashboard (role-specific)
   - Badge: Pending tasks count (if > 0)

2. **Teams Tab** 👥

   - Icon: Users
   - Label: "Teams"
   - Screen: Teams List (role-based)
   - Badge: None

3. **Calendar Tab** 📅

   - Icon: Calendar
   - Label: "Calendar"
   - Screen: Calendar View / Shoots
   - Badge: Today's shoots count (if > 0)

4. **Attendance Tab** ✅

   - Icon: UserCheck
   - Label: "Attendance"
   - Screen: Attendance / Mark Attendance
   - Badge: None

5. **Profile Tab** 👤
   - Icon: User
   - Label: "Profile"
   - Screen: Profile / Settings
   - Badge: None

### Stack Navigation (Within Tabs)

- **Home Stack**:

  - Dashboard → Task Detail
  - Dashboard → Todo Detail

- **Teams Stack**:

  - Teams List → Team Detail → Team Member Detail
  - Teams List → Team Detail → Client Detail
  - Teams List → Team Detail → Shoot Detail

- **Calendar Stack**:

  - Calendar → Shoot Detail → Shoot Stages

- **Attendance Stack**:
  - Attendance → Attendance History
  - Attendance → Leave Request Detail

---

## State Management

### Redux Store Structure

```typescript
{
  auth: {
    user: User | null;
    token: string | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    error: string | null;
  };
  dashboard: {
    stats: DashboardStats | null;
    isLoading: boolean;
    error: string | null;
    lastFetched: number | null;
  };
  tasks: {
    items: Task[];
    selectedTask: Task | null;
    isLoading: boolean;
    error: string | null;
    pagination: {
      page: number;
      limit: number;
      total: number;
    };
    filters: {
      status?: TaskStatus;
      assigneeId?: string;
    };
  };
  todos: {
    items: DailyTodo[];
    isLoading: boolean;
    error: string | null;
    pagination: {
      page: number;
      limit: number;
      total: number;
    };
  };
  attendance: {
    today: Attendance | null;
    history: Attendance[];
    calendar: CalendarEvent[];
    isLoading: boolean;
    error: string | null;
  };
  calendar: {
    events: CalendarEvent[];
    selectedDate: Date;
    isLoading: boolean;
    error: string | null;
  };
  teams: {
    items: Team[];
    selectedTeam: Team | null;
    isLoading: boolean;
    error: string | null;
  };
  notifications: {
    items: Notification[];
    unreadCount: number;
    isLoading: boolean;
    error: string | null;
  };
  offline: {
    isOnline: boolean;
    queuedActions: QueuedAction[];
  };
}
```

### Redux Slices

1. **authSlice**: Authentication state
2. **dashboardSlice**: Dashboard stats
3. **tasksSlice**: Tasks and todos
4. **attendanceSlice**: Attendance data
5. **calendarSlice**: Calendar events
6. **teamsSlice**: Teams data
7. **notificationsSlice**: Notifications
8. **offlineSlice**: Offline state and queued actions

---

## Offline Support

### Strategy

1. **Cache Critical Data**:

   - User profile
   - Dashboard stats
   - Today's tasks
   - Today's attendance
   - Recent calendar events

2. **Queue Actions**:

   - Mark attendance
   - Update task status
   - Create todos
   - Create leave requests

3. **Sync on Reconnect**:
   - Automatically sync queued actions
   - Refresh cached data
   - Show sync status

### Implementation

- Use `redux-persist` for state persistence
- Use `AsyncStorage` for offline data cache
- Use `@react-native-community/netinfo` for network status
- Create offline middleware to queue actions
- Implement sync service to process queue

---

## Push Notifications

### Setup

1. **Android (FCM)**:

   - Set up Firebase project
   - Configure `google-services.json`
   - Request notification permissions

2. **iOS (APNS)**:
   - Set up Apple Developer account
   - Configure APNS certificates
   - Request notification permissions

### Notification Types

1. **Task Assigned**: When a task is assigned to you
2. **Task Updated**: When an assigned task is updated
3. **Task Deleted**: When an assigned task is deleted
4. **Attendance Reminder**: Daily attendance reminder
5. **Leave Request Status**: When leave request is approved/rejected

### Implementation

- Use `expo-notifications` for cross-platform support
- Register device token on login
- Handle foreground and background notifications
- Deep link to relevant screens
- Show in-app notification badge

---

## Real-Time Updates

### Server-Sent Events (SSE)

Use SSE for real-time updates:

1. **Task Updates**: Real-time task status changes
2. **Attendance Updates**: Real-time attendance changes
3. **Notification Updates**: Real-time new notifications
4. **Calendar Updates**: Real-time shoot changes

### Implementation

- Create SSE client service
- Connect on app start (if authenticated)
- Reconnect on network reconnect
- Handle different event types
- Update Redux store on events

---

## Testing Strategy

### Unit Tests

- Test utility functions
- Test Redux reducers
- Test API service functions
- Test form validators

### Integration Tests

- Test authentication flow
- Test task creation and updates
- Test attendance marking
- Test offline queue sync

### E2E Tests (Optional)

- Test complete user flows
- Test navigation
- Test error scenarios

---

## Deployment Plan

### Pre-Deployment

1. **Build Configuration**:

   - Set up app.json/app.config.js
   - Configure app icons and splash screens
   - Set up environment variables

2. **App Store Preparation**:

   - Prepare app screenshots
   - Write app description
   - Prepare privacy policy

3. **Testing**:
   - Test on physical devices
   - Test on different screen sizes
   - Test on different OS versions

### Deployment

1. **Android (Google Play)**:

   - Build AAB (Android App Bundle)
   - Upload to Google Play Console
   - Submit for review

2. **iOS (App Store)**:
   - Build IPA
   - Upload to App Store Connect
   - Submit for review

### Post-Deployment

1. **Monitoring**:

   - Set up crash reporting (Sentry)
   - Monitor API errors
   - Track user analytics

2. **Updates**:
   - Plan for OTA updates (Expo)
   - Plan for native updates

---

## Next Steps

1. Review and approve this plan
2. Set up development environment
3. Initialize Expo project
4. Begin Phase 1 development

---

**Last Updated**: December 2024  
**Status**: Planning Complete - Ready for Development
