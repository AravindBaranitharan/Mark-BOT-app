# 🐐 GOAT ERP - Complete Features & Functionality Documentation

**Last Updated:** December 2024  
**Version:** 2.14  
**Status:** Production Ready

---

## Table of Contents

1. [System Overview](#system-overview)
2. [Authentication & User Management](#authentication--user-management)
3. [Role-Based Access Control](#role-based-access-control)
4. [Dashboard System](#dashboard-system)
5. [Attendance Management System](#attendance-management-system)
6. [Teams Management](#teams-management)
7. [Client Management](#client-management)
8. [Shoot & Calendar Management](#shoot--calendar-management)
9. [Pipeline & Task Management](#pipeline--task-management)
10. [Asset Management](#asset-management)
11. [Invoicing System](#invoicing-system)
12. [Real-Time Updates (SSE)](#real-time-updates-sse)
13. [Activity Logging](#activity-logging)
14. [Settings & Customization](#settings--customization)
15. [Technical Architecture](#technical-architecture)

---

## System Overview

GOAT ERP is a comprehensive Enterprise Resource Planning system designed specifically for video production companies. It provides end-to-end management of teams, clients, shoots, tasks, attendance, and financial operations.

### Key Capabilities

- **Multi-tenant architecture** with role-based access control
- **Real-time collaboration** with Server-Sent Events (SSE)
- **Shoot-centric workflow** organizing all work around shoot dates
- **Comprehensive attendance tracking** with leave management
- **Task and pipeline management** with Kanban boards
- **Client portal** for client account management
- **Financial tracking** with invoicing and payment management

---

## Authentication & User Management

### User Registration & Login

- **Email/Password Authentication**: Secure login using AuthJS v5 (NextAuth)
- **User Registration**: Self-registration with role selection
- **Password Security**:
  - Bcrypt hashing for password storage
  - Force password change on first login
  - Password change tracking
  - Last password change timestamp

### User Profiles

- **Profile Information**:
  - Name, email, phone number
  - Avatar/Profile picture
  - Role assignment
  - Position and skills
  - Hire date and salary information
- **Account Status**: Active/Inactive user management
- **User Preferences**: Sidebar customization preferences

### Password Management

- **Change Password**: Users can change their passwords
- **Password Reset**: Admin-initiated password resets
- **Force Password Change**: System can require password change on next login
- **Password History**: Tracks last password change date

---

## Role-Based Access Control

### User Roles

The system supports **6 distinct user roles**:

1. **DIRECTOR**

   - Full system access
   - Can view all teams, clients, and attendance
   - Can approve leave requests
   - Can manage all shoots and tasks
   - Financial oversight capabilities

2. **PROJECT_MANAGER**

   - Project management access
   - Can view assigned teams and clients
   - Can approve leave requests
   - Can manage shoots and tasks
   - Limited financial access

3. **TEAM_MANAGER**

   - Team-specific management
   - Can view team members' attendance
   - Can assign tasks to team members
   - Can manage team shoots
   - Can view team statistics

4. **TEAM_MEMBER**

   - Personal task and attendance access
   - Can mark own attendance
   - Can request leaves
   - Can view assigned tasks
   - Limited view of team information

5. **CLIENT**

   - Client portal access
   - Can view assigned projects
   - Can view video library
   - Can view invoices
   - Read-only access to most features

6. **ACCOUNTANT**
   - Financial management access
   - Can view all invoices
   - Can manage payments
   - Can view financial reports
   - Limited access to operational features

### Access Control Features

- **Protected Routes**: Middleware-based route protection
- **Role-Based UI**: Interface adapts based on user role
- **Permission Checks**: API-level permission validation
- **Data Filtering**: Automatic data filtering based on role

---

## Dashboard System

### Role-Specific Dashboards

Each user role has a customized dashboard with relevant information:

#### Director Dashboard

- **Overview Statistics**:
  - Total teams, clients, active shoots
  - Total revenue and pending invoices
  - Team performance metrics
- **Quick Actions**: Create team, add client, schedule shoot
- **Recent Activity**: System-wide activity feed
- **Analytics**: Charts and graphs for key metrics

#### Project Manager Dashboard

- **Project Overview**: Assigned projects and their status
- **Team Performance**: Team statistics and metrics
- **Upcoming Deadlines**: Critical deadlines and tasks
- **Client Status**: Client project status overview

#### Team Manager Dashboard

- **Team Statistics**: Team member attendance, task completion
- **Today's Attendance**: Quick view of team attendance
- **Attendance Calendar**: Monthly attendance overview with color-coded dates
- **Pending Requests**: Leave and permission requests from team members
- **Team Tasks**: Assigned tasks and their status

#### Team Member Dashboard

- **Today's Attendance**: Mark attendance, check-in/check-out
- **Attendance Calendar**: Personal attendance calendar
- **My Tasks**: Assigned tasks with status
- **Leave Balance**: Monthly leave balance tracking
- **Upcoming Deadlines**: Personal deadlines

#### Client Dashboard

- **Project Overview**: Assigned projects and status
- **Video Library**: Access to delivered videos
- **Invoices**: View invoices and payment status
- **Shoot Timeline**: Upcoming and past shoots

#### Accountant Dashboard

- **Financial Overview**: Revenue, pending payments, overdue invoices
- **Invoice Management**: Create, send, and track invoices
- **Payment Tracking**: Record payments and update invoice status
- **Financial Reports**: Revenue reports and analytics

### Dashboard Features

- **Dynamic KPI Cards**: Real-time statistics with trend indicators
- **Quick Action Buttons**: Fast access to common actions
- **Recent Activity Feed**: Real-time activity updates
- **Analytics Charts**: Line charts, pie charts, progress charts
- **Performance Metrics**: Key performance indicators
- **Responsive Design**: Mobile-friendly layout

---

## Attendance Management System

### Attendance Tracking

#### Daily Attendance

- **Check-In/Check-Out System**:

  - Record check-in time
  - Record check-out time
  - Automatic working hours calculation
  - Notes and remarks support

- **Attendance Status Types**:

  - **PRESENT**: Employee is present
  - **ABSENT**: Employee is absent
  - **LEAVE**: Employee is on leave
  - **WORK_FROM_HOME**: Employee is working from home
  - **HOLIDAY**: Public holiday

- **Attendance Marking**:
  - Self-marking for team members
  - Admin marking for Directors/Project Managers
  - Bulk marking for multiple users
  - Date-specific marking

#### Attendance Calendar

- **Monthly Calendar View**: Visual calendar with color-coded dates
- **Color Coding**:
  - Green: Present
  - Red: Absent
  - Yellow: Leave (Loss of Pay)
  - Orange: Loss of Pay (specific leave type)
  - Purple: Work From Home
- **Date Selection**: Click dates to view detailed attendance
- **Month Navigation**: Navigate between months
- **Real-Time Updates**: Automatic updates when attendance is marked

#### Attendance Statistics

- **Today's Statistics**:

  - Total employees
  - Present count
  - Absent count
  - On Leave count
  - Work From Home count

- **Monthly Statistics**:

  - Month-wise attendance breakdown
  - Attendance percentage
  - Leave usage statistics
  - Work From Home statistics

- **Date Range Statistics**:
  - Custom date range selection
  - Statistics for selected period
  - Export capabilities

### Leave Management

#### Leave Request System

- **Leave Types**:

  - **SICK_LEAVE**: Medical leave
  - **CASUAL_LEAVE**: Casual leave
  - **EARNED_LEAVE**: Earned/Annual leave
  - **COMPENSATORY_LEAVE**: Compensatory leave
  - **LOSS_OF_PAY**: Unpaid leave
  - **OTHER**: Other leave types

- **Leave Request Workflow**:

  1. Employee submits leave request
  2. Request appears in approver's dashboard
  3. Approver reviews and approves/rejects
  4. Employee receives notification
  5. Attendance automatically updated

- **Leave Approval**:
  - Directors and Project Managers can approve
  - Approval/rejection with comments
  - Automatic attendance record creation
  - Paid/Unpaid leave tracking

#### Paid Leave Tracking

- **Monthly Leave Balance**:

  - Tracks paid and unpaid leaves per month
  - 2 paid leaves limit per month
  - Automatic tracking when leaves are approved
  - Salary deduction tracking for unpaid leaves

- **Leave Balance Display**:
  - Paid leaves used (out of 2)
  - Remaining paid leaves
  - Unpaid leaves used
  - Total leaves used
  - Warning when approaching limit

### Attendance Records

#### Overview Tab (Directors/Project Managers)

- **Monthly Statistics**: Month-wise attendance breakdown
- **Calendar View**: Monthly calendar with attendance markers
- **Loss of Pay Requests**: Scrollable list of pending requests
- **Attendance Records**:
  - All staff members listed
  - Alphabetical sorting
  - Search functionality
  - Mark attendance for any user
  - Detailed information display:
    - Check-in time
    - Check-out time
    - Working hours
    - Notes
    - Status badge

#### Records Tab

- **Attendance History Table**:
  - Date, status, check-in, check-out, notes
  - Filterable and searchable
  - Export capabilities
  - Staff name column for admins

#### My Attendance Tab (Team Members/Managers)

- **Side-by-Side Layout**:
  - Calendar: 1/4 screen width
  - Attendance Records: 3/4 screen width
- **Personal Attendance History**:
  - Complete attendance record
  - Check-in/check-out times
  - Working hours calculation
  - Notes and remarks

### Attendance API Features

- **Optimized Queries**: `calendarOnly` parameter for minimal data transfer
- **Batch Fetching**: `allUsers=true` for fetching all users' attendance in one call
- **Performance Optimization**: Indexed queries for fast lookups
- **Real-Time Updates**: SSE stream for live attendance updates

---

## Teams Management

### Team Creation & Management

- **Create Teams**:

  - Team name and description
  - Team color for calendar display
  - Active/Inactive status
  - Display order customization

- **Edit Teams**:

  - Update team information
  - Change team color
  - Modify display order
  - Toggle sidebar visibility

- **Delete Teams**:
  - Soft delete (mark as inactive)
  - Cascade handling for team members

### Team Members

- **Add Members**:

  - Add existing users to teams
  - Assign member roles (manager/member)
  - Multiple team memberships supported

- **Member Roles**:

  - **Manager**: Can manage team tasks and view team statistics
  - **Member**: Can view assigned tasks and mark attendance

- **Remove Members**: Remove users from teams
- **Reassign Members**: Move members between teams

### Team Features

- **Team Statistics**:

  - Member count
  - Active projects
  - Completed tasks
  - Team performance metrics

- **Team Search**: Search and filter teams
- **Grid/List View**: Toggle between view modes
- **Drag-and-Drop Reordering**: Customize team display order
- **Sidebar Customization**: Show/hide teams in sidebar

### Team Dashboard

- **Team Overview**:

  - Team members list
  - Active shoots
  - Pending tasks
  - Upcoming deadlines

- **Team Logs**: Activity log for team actions
- **Team Pipeline**: Team-specific task pipeline
- **Client Assignments**: Clients assigned to team

---

## Client Management

### Client Profiles

- **Client Information**:

  - Name, email, company
  - Phone number and address
  - Industry/niche
  - Points of contact (multiple POCs)
  - Invoice format preferences
  - Billing cycle
  - Contract start date

- **Client Status**:
  - **Active**: Currently managing content
  - **Closed**: No longer managing content
  - **Requires Topics Approval**: Client-specific approval workflow

### Client Account Management

- **Client Portal Accounts**:

  - Create client accounts for portal access
  - Email-based authentication
  - Password reset functionality
  - Account deactivation/reactivation

- **Account Features**:
  - View assigned projects
  - Access video library
  - View invoices
  - Track shoot timeline

### Shoot-Centric Organization

All client work is organized around **shoot dates**:

- **Shoot Timeline**: Primary navigation for client work
- **Per-Shoot Organization**:
  - **Projects Tab**: Projects associated with shoot
  - **Video Library Tab**: Videos produced from shoot
  - **Assets Tab**: Assets and files for shoot
  - **Mother Doc Kanban**: 8-stage workflow pipeline

### Client Features

- **Team Assignment**: Assign teams to clients
- **Revenue Tracking**: Track revenue per client
- **Shoot Management**: View and manage all shoots for client
- **Project Tracking**: Monitor project progress
- **Video Inventory**: Track video count per client

---

## Shoot & Calendar Management

### Shoot Scheduling

- **Shoot Creation**:

  - Date and time selection
  - Title and description
  - Location tracking
  - Shoot type (indoor/outdoor)
  - Duration (full/half day)
  - Time slot (forenoon/afternoon for half-day)
  - Contact person information
  - Notes and remarks

- **Shoot Status**:

  - **Scheduled**: Shoot is planned
  - **Completed**: Shoot is finished
  - **Cancelled**: Shoot is cancelled
  - **Postponed**: Shoot is rescheduled

- **Shoot Management**:
  - Edit shoot details
  - Postpone shoots
  - Cancel shoots
  - Mark as completed

### Calendar View

- **Monthly Calendar**:

  - Visual calendar with all events
  - Color-coded by team
  - Date selection for details

- **Event Types**:

  - **Shoot**: Video production shoots
  - **Edit Session**: Video editing sessions
  - **Deadline**: Project deadlines
  - **Meeting**: Team/client meetings

- **Calendar Features**:
  - Month navigation
  - Today button
  - Event details on click
  - Upcoming events sidebar
  - Team color coding

### Shoot Stages

- **8-Stage Workflow**:

  1. **Topic**: Topic planning
  2. **Topic Approval**: Client approval of topics
  3. **Script**: Script writing
  4. **Script Approval**: Client approval of scripts
  5. **Shoot**: Video shooting
  6. **Edit**: Video editing
  7. **Final Approval**: Final client approval
  8. **Publish**: Publishing content

- **Stage Management**:
  - Assign stages to team members
  - Set due dates
  - Track completion status
  - Add notes and blockers
  - Mark stages as completed

### Daily Todos

- **Todo Management**:

  - Create daily todos for team members
  - Link to shoots and stages
  - Assign to specific users
  - Set due dates
  - Track completion status

- **Todo Types**:
  - Topics planning
  - Script writing
  - Shooting preparation
  - Editing tasks
  - Quality control
  - Delivery tasks

### Topics Management

- **Topic Creation**:

  - Create topics for shoots
  - Unique topics per shoot
  - Link topics to reels

- **Topic Approval**:
  - Client approval workflow
  - Approval status tracking
  - Comments and feedback

### Reels Management

- **Reel Tracking**:
  - Shoot date
  - Topic/title
  - Writer's name
  - Video editor
  - Video status (Posted, Delivered, etc.)
  - Quality control person
  - Completion dates
  - Delivery dates
  - Posted by and posted date
  - Social media links
  - Display order (drag-and-drop)

---

## Pipeline & Task Management

### Kanban Board

- **4-Column Board**:

  - **To Do**: New tasks
  - **In Progress**: Active tasks
  - **Completed**: Finished tasks
  - **Cancelled**: Cancelled tasks

- **Drag-and-Drop**: Move tasks between columns
- **Task Cards**:
  - Title and description
  - Assignee
  - Due date
  - Priority level
  - Comment count
  - Tags and labels

### Task Management

- **Task Creation**:

  - Title and description
  - Assign to user
  - Set due date
  - Set priority (High, Medium, Low)
  - Link to project
  - Add tags

- **Task Features**:
  - Edit task details
  - Change status
  - Reassign tasks
  - Update due dates
  - Add comments
  - Track completion

### Pipeline Stages

- **Customizable Stages**: Client-specific pipeline stages
- **Pipeline Items**: Deliverables in pipeline
- **Stage Tracking**: Track items through stages
- **Due Date Management**: Set and track due dates

### Task Features

- **Search & Filter**:

  - Search by title/description
  - Filter by assignee
  - Filter by status
  - Filter by priority
  - Filter by due date

- **Comments**: Add comments to tasks
- **Notifications**: Notify assignees of task updates
- **Overdue Alerts**: Visual indicators for overdue tasks

---

## Asset Management

### Asset Repository

- **Asset Types**:

  - **Video**: Video files
  - **Image**: Image files
  - **Audio**: Audio files
  - **Document**: Document files

- **Asset Information**:
  - Name and description
  - File path and size
  - MIME type
  - Upload date
  - Uploaded by

### Asset Status

- **Status Types**:
  - **Draft**: Initial upload
  - **Uploaded**: File uploaded
  - **Approved**: Approved for use
  - **Rejected**: Rejected

### Asset Features

- **File Upload**: Upload assets to projects
- **Search & Filter**: Find assets by type, status, project
- **Grid/List View**: Toggle between view modes
- **Approval Workflow**: Request and track approvals
- **File Management**: Organize and categorize assets

---

## Invoicing System

### Invoice Management

- **Invoice Creation**:

  - Invoice number (auto-generated)
  - Client selection
  - Amount
  - Due date
  - Description

- **Invoice Status**:
  - **Draft**: Invoice created but not sent
  - **Sent**: Invoice sent to client
  - **Paid**: Payment received
  - **Overdue**: Past due date
  - **Cancelled**: Invoice cancelled

### Payment Tracking

- **Payment Recording**:

  - Record payment date
  - Update invoice status
  - Track payment history

- **Financial Reports**:
  - Revenue reports
  - Pending payments
  - Overdue invoices
  - Payment history

### Invoice Features

- **Client Invoicing**: Generate invoices for clients
- **Payment Reminders**: Track overdue invoices
- **Financial Analytics**: Revenue and payment analytics
- **Export Capabilities**: Export invoices and reports

---

## Real-Time Updates (SSE)

### Server-Sent Events Infrastructure

The system uses **Server-Sent Events (SSE)** for real-time updates across the application, eliminating the need for polling and reducing database load by 70-95%.

### SSE Streams

1. **Activity Logs Stream** (`/api/activity-logs/stream`)

   - Real-time activity log updates
   - Team-specific filtering
   - Role-based access control

2. **Client Inventory Stream** (`/api/clients/stream`)

   - Real-time client list updates
   - Team-specific filtering
   - Dashboard integration

3. **Calendar/Shoots Stream** (`/api/shoots/stream`)

   - Real-time shoot updates
   - Date range filtering
   - Team-specific filtering
   - Hybrid SSE/Polling for concurrent user safety

4. **Attendance Updates Stream** (`/api/attendance/stream`)

   - Real-time attendance updates
   - Month-based filtering
   - User-specific filtering

5. **Pipeline/Task Updates Stream** (`/api/pipeline/stream`)
   - Real-time task updates
   - Client and user filtering
   - Kanban board integration

### Multi-User Safety

- **Interaction Tracking**: Prevents SSE updates from interfering with active user interactions
- **Hybrid Approach**: Uses polling during active interactions, SSE when idle
- **Stable Props**: Memoized props prevent unnecessary re-renders
- **Deferred Updates**: Queues updates during interactions, processes after completion

### Redis Pub/Sub

- **Event Broadcasting**: Redis pub/sub for cross-server event distribution
- **Channel-Based**: Separate channels for different event types
- **Graceful Fallback**: Automatic fallback to polling if Redis unavailable
- **Connection Management**: Proper connection lifecycle management

---

## Activity Logging

### Activity Tracking

- **Action Types**:

  - Created, Updated, Deleted
  - Status Changed
  - Assigned, Reassigned
  - Approved, Rejected

- **Entity Types**:
  - Shoots, Deadlines, Reels
  - Todos, Teams, Tasks
  - Clients, Projects
  - Attendance, Leave Requests

### Activity Log Features

- **Comprehensive Logging**: All user actions are logged
- **Metadata Storage**: Stores old/new values, context
- **Team Filtering**: Filter logs by team
- **User Filtering**: Filter logs by user
- **Real-Time Updates**: SSE stream for live log updates
- **Search & Filter**: Search logs by action, entity, user

### Activity Log Display

- **Timeline View**: Chronological activity display
- **Team Logs**: Team-specific activity logs
- **User Activity**: Individual user activity tracking
- **Entity History**: Complete history of entity changes

---

## Settings & Customization

### Sidebar Customization

- **Item Reordering**: Drag-and-drop to reorder sidebar items
- **Hide Items**: Hide unused sidebar items
- **Category Organization**: Organize items by categories
- **User Preferences**: Per-user sidebar preferences

### User Preferences

- **Sidebar Preferences**: Custom sidebar layout
- **Display Preferences**: UI customization options
- **Notification Preferences**: Notification settings

### System Settings

- **Team Management**: Configure team settings
- **Client Settings**: Client-specific configurations
- **Invoice Settings**: Invoice format and billing preferences

---

## Technical Architecture

### Technology Stack

- **Frontend**:

  - Next.js 15.5.4 (App Router)
  - TypeScript
  - Tailwind CSS v4
  - shadcn/ui components
  - Lucide React icons

- **Backend**:

  - Next.js API Routes
  - Prisma ORM
  - PostgreSQL database
  - Redis (for pub/sub and caching)

- **Authentication**:

  - AuthJS v5 (NextAuth)
  - JWT sessions
  - Bcrypt password hashing

- **Real-Time**:
  - Server-Sent Events (SSE)
  - Redis Pub/Sub
  - EventSource API

### Database Schema

- **20+ Models**: Comprehensive data models
- **Relationships**: Proper foreign key relationships
- **Indexes**: Optimized database indexes
- **Constraints**: Data integrity constraints
- **Enums**: Type-safe enumerations

### API Architecture

- **RESTful APIs**: Standard REST endpoints
- **SSE Streams**: Real-time event streams
- **Role-Based Access**: API-level permission checks
- **Error Handling**: Comprehensive error handling
- **Performance Optimization**: Optimized queries and caching

### Performance Features

- **Query Optimization**:

  - Indexed queries
  - Batch fetching
  - Minimal data transfer (`calendarOnly` parameter)
  - Efficient joins

- **Caching**:

  - Redis caching layer
  - Dashboard stats caching
  - Client list caching
  - Cache invalidation strategies

- **Real-Time Efficiency**:
  - SSE instead of polling
  - Event-driven updates
  - Reduced database load

### Security Features

- **Authentication**: Secure login system
- **Authorization**: Role-based access control
- **Password Security**: Bcrypt hashing
- **Route Protection**: Middleware-based protection
- **Data Filtering**: Automatic data filtering by role

---

## Summary

GOAT ERP is a comprehensive, production-ready ERP system with:

- ✅ **6 User Roles** with distinct access levels
- ✅ **Real-Time Updates** via Server-Sent Events
- ✅ **Comprehensive Attendance Management** with leave tracking
- ✅ **Shoot-Centric Workflow** for video production
- ✅ **Task & Pipeline Management** with Kanban boards
- ✅ **Client Portal** for client access
- ✅ **Financial Management** with invoicing
- ✅ **Team Collaboration** with activity logging
- ✅ **Modern UI/UX** with responsive design
- ✅ **Performance Optimized** with caching and SSE

The system is designed to scale and handle multiple concurrent users while maintaining data integrity and providing a smooth user experience.

---

**Document Version:** 1.0  
**Last Updated:** December 2024  
**Maintained By:** Development Team
