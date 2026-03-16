# 🏗️ GOAT ERP - Complete API Architecture Documentation

**Version:** 2.0  
**Last Updated:** December 2024  
**Framework:** Next.js 14+ (App Router)  
**Database:** PostgreSQL (Prisma ORM)

---

## Table of Contents

1. [Overview](#overview)
2. [Authentication](#authentication)
3. [Mobile API Endpoints](#mobile-api-endpoints)
4. [Web API Endpoints](#web-api-endpoints)
5. [Request Flow](#request-flow)
6. [Response Format](#response-format)
7. [Error Handling](#error-handling)
8. [Pagination](#pagination)
9. [Real-Time Updates](#real-time-updates)
10. [Caching Strategy](#caching-strategy)
11. [Security](#security)
12. [Database Architecture](#database-architecture)

---

## Overview

### Purpose

This document provides a comprehensive guide to all API endpoints for both web and mobile applications, including detailed specifications, request/response formats, authentication, and best practices.

### Key Principles

1. **Separation**: Mobile endpoints (`/api/mobile/*`) are separate from web endpoints (`/api/*`)
2. **Consistency**: Both follow similar patterns but with mobile-specific optimizations
3. **Tracking**: All mobile requests are tracked via path and headers
4. **Zero Impact**: Mobile endpoints don't affect web application functionality
5. **Documentation**: All endpoints are fully documented with examples

### Base URLs

- **Development**: `http://localhost:3000/api`
- **Production**: `https://your-domain.com/api`

---

## Authentication

### Mobile Authentication (JWT)

**Endpoint**: `POST /api/auth/mobile/login`

**Request Headers:**

```
Content-Type: application/json
```

**Request Body:**

```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Success Response (200):**

```json
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "user-id",
      "email": "user@example.com",
      "name": "User Name",
      "role": "TEAM_MEMBER",
      "avatar": "avatar-url-or-null"
    },
    "expiresAt": "2024-12-31T23:59:59.000Z"
  }
}
```

**Error Responses:**

- `400`: Missing email or password
- `401`: Invalid credentials, inactive account, or no password set
- `500`: Server configuration error

**Token Details:**

- **Expiration**: 30 days
- **Algorithm**: HS256
- **Payload**: `{ id, email, name, role, sub }`
- **Storage**: Store securely in mobile app (AsyncStorage/Keychain)

**Subsequent Requests:**
Include token in Authorization header:

```
Authorization: Bearer <token>
X-Platform: mobile
X-App-Version: 1.0.0
X-Device-Type: ios|android
X-Device-ID: <unique-device-id>
X-Request-ID: <optional-request-id>
```

### Web Authentication (NextAuth)

**Endpoint**: `POST /api/auth/[...nextauth]`

- Uses HTTP-only session cookies
- Managed by NextAuth.js
- Session validated via `auth()` middleware

---

## Mobile API Endpoints

### 1. Dashboard

#### Get Dashboard Statistics

**Endpoint**: `GET /api/mobile/dashboard/stats`

**Authentication**: Required (JWT Bearer Token)

**Query Parameters:**

| Parameter | Type   | Required | Description                                     |
| --------- | ------ | -------- | ----------------------------------------------- |
| `teamId`  | string | No       | Filter stats for a specific team (Team Manager) |

**Response Format**: Varies by user role

**Notes:**

- When `teamId` is provided, all statistics are filtered to that specific team
- When not provided, returns organization-wide statistics
- For Team Managers, validates that they manage the specified team
- Returns 404 if team not found, 403 if user doesn't have access

**Director Response:**

```json
{
  "success": true,
  "data": {
    "overview": {
      "totalProjects": 10,
      "activeProjects": 5,
      "totalClients": 8,
      "totalRevenue": 50000,
      "pendingInvoices": 3,
      "postponedShootsCount": 2,
      "cancelledShootsCount": 1,
      "totalTeams": 3,
      "teamMembers": 15
    },
    "teamPerformance": {...},
    "recentActivity": [...],
    "charts": {...}
  },
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  },
  "cached": false
}
```

**Project Manager Response:**

```json
{
  "success": true,
  "data": {
    "overview": {
      "myProjects": 5,
      "myTasks": 12,
      "overdueTasks": 2,
      "upcomingDeadlines": 3
    },
    "myProjects": [...],
    "myTasks": [...],
    "teamTasks": [...],
    "charts": {...}
  },
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

**Team Manager Response:**

```json
{
  "success": true,
  "data": {
    "overview": {
      "teamMembers": 8,
      "teamProjects": 5,
      "teamTasks": 15,
      "teamClients": 12
    },
    "teamMembers": [...],
    "teamProjects": [...],
    "teamTasks": [...],
    "teamPerformance": {...},
    "charts": {...}
  },
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

**Team Member Response:**

```json
{
  "success": true,
  "data": {
    "overview": {
      "myTasks": 8,
      "completedTasks": 5,
      "upcomingDeadlines": 2
    },
    "myTasks": [...],
    "upcomingDeadlines": [...],
    "recentComments": [...],
    "charts": {...}
  },
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

**Caching**: Results are cached for 5 minutes per user/role combination

---

### 2. Tasks

#### List Tasks

**Endpoint**: `GET /api/mobile/tasks`

**Authentication**: Required (JWT Bearer Token)

**Query Parameters:**

| Parameter    | Type   | Required | Default | Description                                     |
| ------------ | ------ | -------- | ------- | ----------------------------------------------- |
| `assigneeId` | string | No       | -       | Filter by assignee ID                           |
| `projectId`  | string | No       | -       | Filter by project ID                            |
| `status`     | string | No       | -       | Filter by status (TODO, IN_PROGRESS, COMPLETED) |
| `page`       | number | No       | 1       | Page number                                     |
| `limit`      | number | No       | 20      | Items per page (max: 100)                       |

**Example Request:**

```
GET /api/mobile/tasks?assigneeId=user-123&status=TODO&page=1&limit=20
Authorization: Bearer <token>
```

**Success Response (200):**

```json
{
  "success": true,
  "data": [
    {
      "id": "task-id",
      "title": "Task Title",
      "description": "Task description",
      "status": "TODO",
      "assigneeId": "user-id",
      "projectId": "project-id",
      "dueDate": "2024-12-31T23:59:59.000Z",
      "assignee": {
        "id": "user-id",
        "name": "Assignee Name",
        "email": "assignee@example.com"
      },
      "creator": {
        "id": "creator-id",
        "name": "Creator Name",
        "email": "creator@example.com"
      },
      "project": {
        "id": "project-id",
        "name": "Project Name"
      },
      "createdAt": "2024-01-01T00:00:00.000Z",
      "updatedAt": "2024-01-01T00:00:00.000Z"
    }
  ],
  "meta": {
    "version": "1.0",
    "platform": "mobile",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 100,
      "totalPages": 5
    }
  }
}
```

#### Create Task

**Endpoint**: `POST /api/mobile/tasks`

**Authentication**: Required (JWT Bearer Token)

**Request Body:**

```json
{
  "title": "Task Title",
  "description": "Task description (optional)",
  "status": "TODO",
  "assigneeId": "user-id (optional)",
  "projectId": "project-id (optional)",
  "dueDate": "2024-12-31T23:59:59.000Z (optional)"
}
```

**Success Response (201):**

```json
{
  "success": true,
  "data": {
    "id": "task-id",
    "title": "Task Title",
    "description": "Task description",
    "status": "TODO",
    "assigneeId": "user-id",
    "projectId": "project-id",
    "dueDate": "2024-12-31T23:59:59.000Z",
    "creatorId": "creator-id",
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:00.000Z"
  },
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

**Notes:**

- Creates notification for assignee if different from creator
- Publishes to Redis for real-time updates
- Logs activity

#### Get Task by ID

**Endpoint**: `GET /api/mobile/tasks/[id]`

**Authentication**: Required (JWT Bearer Token)

**Success Response (200):**

```json
{
  "success": true,
  "data": {
    "id": "task-id",
    "title": "Task Title",
    "description": "Task description",
    "status": "TODO",
    "assigneeId": "user-id",
    "projectId": "project-id",
    "dueDate": "2024-12-31T23:59:59.000Z",
    "assignee": {...},
    "creator": {...},
    "project": {...},
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:00.000Z"
  },
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

**Error Response (404):**

```json
{
  "success": false,
  "error": "Task not found",
  "code": "NOT_FOUND",
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

#### Update Task

**Endpoint**: `PATCH /api/mobile/tasks/[id]`

**Authentication**: Required (JWT Bearer Token)

**Request Body:**

```json
{
  "title": "Updated Title (optional)",
  "description": "Updated description (optional)",
  "status": "IN_PROGRESS (optional)",
  "assigneeId": "new-assignee-id (optional)",
  "dueDate": "2024-12-31T23:59:59.000Z (optional)"
}
```

**Success Response (200):**

```json
{
  "success": true,
  "data": {
    "id": "task-id",
    "title": "Updated Title",
    "status": "IN_PROGRESS",
    ...
  },
  "message": "Task updated successfully",
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

**Notes:**

- If assignee changes, creates notification for new assignee
- Publishes to Redis for real-time updates
- Logs activity

#### Delete Task

**Endpoint**: `DELETE /api/mobile/tasks/[id]`

**Authentication**: Required (JWT Bearer Token)

**Success Response (200):**

```json
{
  "success": true,
  "data": null,
  "message": "Task deleted successfully",
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

**Notes:**

- Creates notification for assignee if different from deleter
- Publishes to Redis for real-time updates
- Logs activity

---

### 3. Daily Todos

#### List Daily Todos

**Endpoint**: `GET /api/mobile/daily-todos`

**Authentication**: Required (JWT Bearer Token)

**Query Parameters:**

| Parameter    | Type         | Required | Default      | Description               |
| ------------ | ------------ | -------- | ------------ | ------------------------- |
| `teamId`     | string       | No       | -            | Filter by team ID         |
| `date`       | string (ISO) | No       | -            | Filter by specific date   |
| `assigneeId` | string       | No       | Current user | Filter by assignee ID     |
| `page`       | number       | No       | 1            | Page number               |
| `limit`      | number       | No       | 20           | Items per page (max: 100) |

**Role-Based Behavior:**

- **TEAM_MEMBER**: Only sees their own todos
- **TEAM_MANAGER/PROJECT_MANAGER**: Can see all team todos

**Success Response (200):**

```json
{
  "success": true,
  "data": [
    {
      "id": "todo-id",
      "title": "Todo Title",
      "description": "Todo description",
      "status": "PENDING",
      "date": "2024-12-31T00:00:00.000Z",
      "assignedToId": "user-id",
      "teamId": "team-id",
      "shootId": "shoot-id (optional)",
      "shootStageId": "stage-id (optional)",
      "deadlineType": "editing (optional)",
      "assignedTo": {
        "id": "user-id",
        "name": "Assignee Name",
        "email": "assignee@example.com",
        "isActive": true
      },
      "createdBy": {
        "id": "creator-id",
        "name": "Creator Name",
        "email": "creator@example.com"
      },
      "shootStage": {
        "id": "stage-id",
        "shoot": {
          "id": "shoot-id",
          "client": {
            "id": "client-id",
            "name": "Client Name"
          }
        }
      },
      "createdAt": "2024-01-01T00:00:00.000Z",
      "updatedAt": "2024-01-01T00:00:00.000Z"
    }
  ],
  "meta": {
    "version": "1.0",
    "platform": "mobile",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 50,
      "totalPages": 3
    }
  }
}
```

#### Create Daily Todo

**Endpoint**: `POST /api/mobile/daily-todos`

**Authentication**: Required (JWT Bearer Token)

**Required Roles**: `TEAM_MANAGER`, `DIRECTOR`, `PROJECT_MANAGER`

**Request Body:**

```json
{
  "title": "Todo Title",
  "description": "Todo description (optional)",
  "date": "2024-12-31T00:00:00.000Z",
  "assignedToId": "user-id",
  "teamId": "team-id",
  "shootId": "shoot-id (optional)",
  "shootStageId": "stage-id (optional)",
  "deadlineType": "editing (optional)",
  "topic": "Topic name (optional, for editing tasks)"
}
```

**Success Response (201):**

```json
{
  "success": true,
  "data": {
    "id": "todo-id",
    "title": "Todo Title",
    "description": "Todo description",
    "status": "PENDING",
    "date": "2024-12-31T00:00:00.000Z",
    "assignedToId": "user-id",
    "teamId": "team-id",
    ...
  },
  "message": "Daily todo created successfully",
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

**Special Behavior:**

- If `deadlineType` is "editing" and `topic` is provided, automatically assigns user to reel's `videoEditor` field
- If video editor already assigned, returns 400 error
- Creates notification for assignee
- Publishes to Redis for real-time updates

#### Update Daily Todo

**Endpoint**: `PATCH /api/mobile/daily-todos/[id]`

**Authentication**: Required (JWT Bearer Token)

**Request Body:**

```json
{
  "title": "Updated Title (optional)",
  "description": "Updated description (optional)",
  "status": "COMPLETED (optional)",
  "assignedToId": "new-assignee-id (optional)",
  "date": "2024-12-31T00:00:00.000Z (optional)",
  "topic": "New topic (optional)"
}
```

**Role Restrictions:**

- **TEAM_MEMBER**: Can only edit their own todos, cannot change assignment or date
- **TEAM_MANAGER/PROJECT_MANAGER**: Can edit any todo

**Success Response (200):**

```json
{
  "success": true,
  "data": {
    "id": "todo-id",
    "title": "Updated Title",
    ...
  },
  "message": "Daily todo updated successfully",
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

#### Delete Daily Todo

**Endpoint**: `DELETE /api/mobile/daily-todos/[id]`

**Authentication**: Required (JWT Bearer Token)

**Required Roles**: `TEAM_MANAGER`, `DIRECTOR`, `PROJECT_MANAGER`

**Success Response (200):**

```json
{
  "success": true,
  "data": null,
  "message": "Daily todo deleted successfully",
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

**Special Behavior:**

- If `deadlineType` is "editing" and topic exists, clears reel's `videoEditor` field
- Creates notification for assignee
- Publishes to Redis for real-time updates

---

### 4. Shoots

#### List Shoots

**Endpoint**: `GET /api/mobile/shoots`

**Authentication**: Required (JWT Bearer Token)

**Query Parameters:**

| Parameter          | Type         | Required | Default | Description               |
| ------------------ | ------------ | -------- | ------- | ------------------------- |
| `startDate`        | string (ISO) | No       | -       | Filter by start date      |
| `endDate`          | string (ISO) | No       | -       | Filter by end date        |
| `teamId`           | string       | No       | -       | Filter by team ID         |
| `clientId`         | string       | No       | -       | Filter by client ID       |
| `includeCancelled` | boolean      | No       | false   | Include cancelled shoots  |
| `includePostponed` | boolean      | No       | false   | Include postponed shoots  |
| `page`             | number       | No       | 1       | Page number               |
| `limit`            | number       | No       | 20      | Items per page (max: 100) |

**Success Response (200):**

```json
{
  "success": true,
  "data": [
    {
      "id": "shoot-id",
      "title": "Shoot Title",
      "date": "2024-12-31T00:00:00.000Z",
      "timeSlot": "MORNING",
      "location": "Location",
      "status": "SCHEDULED",
      "clientId": "client-id",
      "teamId": "team-id",
      "client": {
        "id": "client-id",
        "name": "Client Name",
        "email": "client@example.com",
        "company": "Company Name",
        "requiresTopicsApproval": true
      },
      "team": {
        "id": "team-id",
        "name": "Team Name",
        "color": "#FF5733"
      },
      "shootStages": [
        {
          "id": "stage-id",
          "assignedTo": {
            "id": "user-id",
            "name": "User Name",
            "email": "user@example.com"
          }
        }
      ]
    }
  ],
  "meta": {
    "version": "1.0",
    "platform": "mobile",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 50,
      "totalPages": 3
    }
  }
}
```

**Note**: By default, excludes CANCELLED and POSTPONED shoots unless explicitly requested.

#### Get Upcoming Shoots

**Endpoint**: `GET /api/mobile/shoots/upcoming`

**Authentication**: Required (JWT Bearer Token)

**Query Parameters:**

| Parameter | Type   | Required | Default | Description                   |
| --------- | ------ | -------- | ------- | ----------------------------- |
| `days`    | number | No       | 7       | Number of days ahead to fetch |
| `teamId`  | string | No       | -       | Filter by team ID             |

**Success Response (200):**

```json
{
  "success": true,
  "data": {
    "shoots": [
      {
        "id": "shoot-id",
        "title": "Shoot Title",
        "client": "Client Name",
        "date": "2024-12-31T00:00:00.000Z",
        "timeLabel": "Morning",
        "location": "Location",
        "status": "SCHEDULED",
        "clientId": "client-id",
        "teamId": "team-id",
        "team": {
          "id": "team-id",
          "name": "Team Name",
          "color": "#FF5733"
        },
        "client": {
          "id": "client-id",
          "name": "Client Name",
          "email": "client@example.com",
          "company": "Company Name"
        }
      }
    ],
    "days": 7,
    "startDate": "2024-12-24T00:00:00.000Z",
    "endDate": "2024-12-31T23:59:59.999Z"
  },
  "meta": {
    "version": "1.0",
    "platform": "mobile"
  }
}
```

**Note**: Automatically excludes CANCELLED and POSTPONED shoots.

---

### 5. Clients

#### List Clients

**Endpoint**: `GET /api/mobile/clients`

**Authentication**: Required (JWT Bearer Token)

**Required Roles**: `DIRECTOR`, `PROJECT_MANAGER`, `TEAM_MANAGER`, `ACCOUNTANT`

**Query Parameters:**

| Parameter   | Type   | Required | Default | Description                                     |
| ----------- | ------ | -------- | ------- | ----------------------------------------------- |
| `page`      | number | No       | 1       | Page number                                     |
| `limit`     | number | No       | 100     | Items per page (max: 100)                       |
| `sortBy`    | string | No       | "name"  | Sort field: "name", "company", "videoInventory" |
| `sortOrder` | string | No       | "asc"   | Sort order: "asc", "desc"                       |
| `teamId`    | string | No       | -       | Filter by team ID                               |

**Success Response (200):**

```json
{
  "success": true,
  "data": [
    {
      "id": "client-id",
      "name": "Client Name",
      "company": "Company Name",
      "email": "client@example.com",
      "videoInventory": 15
    }
  ],
  "meta": {
    "version": "1.0",
    "platform": "mobile",
    "pagination": {
      "page": 1,
      "limit": 100,
      "total": 50,
      "totalPages": 1
    }
  }
}
```

**Video Inventory Calculation:**

- Counts reels with `videoStatus: "stashed"` for each client
- Defaults to 0 if no stashed reels

---

## Web API Endpoints

### Overview

Web endpoints use NextAuth session-based authentication and follow similar patterns to mobile endpoints but with web-specific optimizations.

### Key Web Endpoints

#### Authentication

- `POST /api/auth/[...nextauth]` - NextAuth login/session management
- `POST /api/auth/register` - User registration
- `POST /api/auth/change-password` - Change password

#### Dashboard

- `GET /api/dashboard/stats` - Dashboard statistics (role-based)

#### Tasks

- `GET /api/tasks` - List tasks
- `POST /api/tasks` - Create task
- `GET /api/tasks/[id]` - Get task
- `PATCH /api/tasks/[id]` - Update task
- `DELETE /api/tasks/[id]` - Delete task

#### Daily Todos

- `GET /api/daily-todos` - List daily todos
- `POST /api/daily-todos` - Create daily todo
- `GET /api/daily-todos/[id]` - Get daily todo
- `PATCH /api/daily-todos/[id]` - Update daily todo
- `DELETE /api/daily-todos/[id]` - Delete daily todo
- `GET /api/daily-todos/stream` - SSE stream for real-time updates

#### Attendance

- `GET /api/attendance` - List attendance records
- `POST /api/attendance` - Create/update attendance
- `PATCH /api/attendance/[id]` - Update attendance
- `GET /api/attendance/stats` - Attendance statistics
- `GET /api/attendance/stream` - SSE stream for real-time updates

#### Shoots

- `GET /api/shoots` - List shoots
- `POST /api/shoots` - Create shoot
- `GET /api/shoots/[id]` - Get shoot
- `PATCH /api/shoots/[id]` - Update shoot
- `DELETE /api/shoots/[id]` - Delete shoot
- `POST /api/shoots/[id]/postpone` - Postpone shoot
- `POST /api/shoots/[id]/status` - Update shoot status
- `GET /api/shoots/stream` - SSE stream for real-time updates

#### Clients

- `GET /api/clients` - List clients
- `POST /api/clients` - Create client
- `GET /api/clients/[id]` - Get client
- `PATCH /api/clients/[id]` - Update client
- `DELETE /api/clients/[id]` - Delete client
- `POST /api/clients/[id]/assign-team` - Assign team to client
- `POST /api/clients/[id]/close` - Close client
- `POST /api/clients/[id]/reopen` - Reopen client
- `POST /api/clients/[id]/create-account` - Create client account
- `POST /api/clients/[id]/reset-password` - Reset client password
- `POST /api/clients/[id]/deactivate-account` - Deactivate client account
- `GET /api/clients/stream` - SSE stream for real-time updates

#### Teams

- `GET /api/teams` - List teams
- `POST /api/teams` - Create team
- `GET /api/teams/[id]` - Get team
- `PATCH /api/teams/[id]` - Update team
- `DELETE /api/teams/[id]` - Delete team
- `GET /api/teams/[id]/members` - List team members
- `POST /api/teams/[id]/members` - Add team member
- `DELETE /api/teams/[id]/members/[memberId]` - Remove team member
- `POST /api/teams/[id]/members/[memberId]/reassign` - Reassign team member
- `GET /api/teams/[id]/clients` - List team clients
- `POST /api/teams/[id]/clients` - Add client to team
- `DELETE /api/teams/[id]/clients/[clientId]` - Remove client from team
- `POST /api/teams/reorder` - Reorder teams

#### Notifications

- `GET /api/notifications` - List notifications
- `GET /api/notifications/[id]` - Get notification
- `PATCH /api/notifications/[id]/read` - Mark notification as read
- `POST /api/notifications/read-all` - Mark all notifications as read
- `GET /api/notifications/stream` - SSE stream for real-time notifications

#### Leave Requests

- `GET /api/leave-requests` - List leave requests
- `POST /api/leave-requests` - Create leave request
- `GET /api/leave-requests/[id]` - Get leave request
- `PATCH /api/leave-requests/[id]` - Update leave request
- `DELETE /api/leave-requests/[id]` - Delete leave request
- `POST /api/leave-requests/[id]/approve` - Approve leave request
- `GET /api/leave-balance` - Get leave balance

#### Staff

- `GET /api/staff` - List staff members
- `POST /api/staff` - Create staff member
- `GET /api/staff/[id]` - Get staff member
- `PATCH /api/staff/[id]` - Update staff member
- `DELETE /api/staff/[id]` - Delete staff member
- `POST /api/staff/[id]/deactivate` - Deactivate staff member
- `POST /api/staff/[id]/reactivate` - Reactivate staff member
- `POST /api/staff/[id]/create-account` - Create staff account
- `POST /api/staff/[id]/reset-password` - Reset staff password

#### Activity Logs

- `GET /api/activity-logs` - List activity logs
- `GET /api/activity-logs/stream` - SSE stream for real-time activity logs

#### Calendar

- `GET /api/calendar` - Get calendar events

#### Pipeline

- `GET /api/pipeline` - Get pipeline data
- `GET /api/pipeline/stream` - SSE stream for real-time pipeline updates

---

## Request Flow

### Mobile Request Flow

```
1. Mobile App
   ↓
2. API Client (Axios/Fetch)
   Headers:
   - Authorization: Bearer <token>
   - X-Platform: mobile
   - X-App-Version: 1.0.0
   - X-Device-Type: ios|android
   - X-Device-ID: <unique-id>
   - X-Request-ID: <optional-id>
   ↓
3. API Route Handler (/api/mobile/*)
   ↓
4. getAuthenticatedUser() → JWT Verification
   ↓
5. extractRequestMetadata() → Log request
   ↓
6. Business Logic
   ↓
7. Database Query (Prisma)
   ↓
8. createSuccessResponse() / createErrorResponse()
   ↓
9. Response (JSON with meta.platform: "mobile")
```

### Web Request Flow

```
1. Browser
   ↓
2. Next.js Middleware (Route Protection)
   ↓
3. API Route Handler (/api/*)
   ↓
4. auth() → Session Check
   ↓
5. Business Logic
   ↓
6. Database Query (Prisma)
   ↓
7. Response (JSON)
```

---

## Response Format

### Standard Success Response

```typescript
{
  success: true;
  data: any;
  message?: string;
  meta: {
    version: string;
    platform: "mobile" | "web";
    requestId?: string;
    pagination?: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
  cached?: boolean;
}
```

### Standard Error Response

```typescript
{
  success: false;
  error: string;
  code?: string;
  details?: any;
  meta: {
    version: string;
    platform: "mobile" | "web";
    requestId?: string;
  };
}
```

---

## Error Handling

### Error Codes

| Code               | HTTP Status | Description                                    |
| ------------------ | ----------- | ---------------------------------------------- |
| `UNAUTHORIZED`     | 401         | Authentication required or invalid token       |
| `FORBIDDEN`        | 403         | Insufficient permissions                       |
| `VALIDATION_ERROR` | 400         | Invalid input data                             |
| `NOT_FOUND`        | 404         | Resource not found                             |
| `CONFLICT`         | 409         | Resource conflict (e.g., duplicate assignment) |
| `INTERNAL_ERROR`   | 500         | Server error                                   |

### Error Response Example

```json
{
  "success": false,
  "error": "Invalid input data",
  "code": "VALIDATION_ERROR",
  "details": {
    "email": "Email is required",
    "password": "Password must be at least 8 characters"
  },
  "meta": {
    "version": "1.0",
    "platform": "mobile",
    "requestId": "req-123"
  }
}
```

---

## Pagination

### Pagination Parameters

- `page` (optional): Page number (default: 1, min: 1)
- `limit` (optional): Items per page (default: 20, max: 100)

### Pagination Response

```json
{
  "success": true,
  "data": [...],
  "meta": {
    "version": "1.0",
    "platform": "mobile",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 100,
      "totalPages": 5
    }
  }
}
```

### Implementation

```typescript
const page = parseInt(searchParams.get("page") || "1");
const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100);
const skip = (page - 1) * limit;

const [items, total] = await Promise.all([
  prisma.model.findMany({
    skip,
    take: limit,
    // ... filters, includes, etc.
  }),
  prisma.model.count({
    // ... same filters
  }),
]);
```

---

## Real-Time Updates

### Server-Sent Events (SSE)

**Web Endpoints:**

- `GET /api/notifications/stream` - Real-time notifications
- `GET /api/daily-todos/stream` - Real-time daily todos
- `GET /api/attendance/stream` - Real-time attendance
- `GET /api/shoots/stream` - Real-time shoots
- `GET /api/clients/stream` - Real-time clients
- `GET /api/activity-logs/stream` - Real-time activity logs
- `GET /api/pipeline/stream` - Real-time pipeline updates

**Mobile Endpoints:**

- `GET /api/mobile/notifications/stream` - Real-time notifications (planned)

### Event Format

```typescript
{
  type: "notification" | "task" | "todo" | "attendance" | "shoot" | "client";
  event: "created" | "updated" | "deleted" | "status-changed";
  data: any;
}
```

### Redis Pub/Sub Channels

- `notifications:user:{userId}` - User-specific notifications
- `tasks:user:{userId}` - User-specific tasks
- `tasks:created` - Task creation events
- `tasks:updated` - Task update events
- `tasks:deleted` - Task deletion events
- `tasks:status-changed` - Task status changes
- `todos:user:{userId}` - User-specific todos
- `todos:team:{teamId}` - Team-specific todos
- `todos:created` - Todo creation events
- `todos:updated` - Todo update events
- `todos:deleted` - Todo deletion events

---

## Caching Strategy

### Redis Caching

**Cached Data:**

- Dashboard stats (5 minutes TTL)
- Client lists (varies by team)
- Team lists
- User profiles

**Cache Keys:**

```
dashboard:stats:user:{userId}:role:{role}
clients:list:{teamId}:{includeInactive}
teams:list:{userId}
user:profile:{userId}
```

### Cache Invalidation

**Strategies:**

1. **Time-based**: Cache expires after TTL
2. **Event-based**: Invalidate on data changes
3. **Manual**: Invalidate via API

**Implementation:**

```typescript
// Cache
await redis.set(
  `dashboard:stats:user:${userId}:role:${role}`,
  JSON.stringify(stats),
  "EX",
  300 // 5 minutes
);

// Invalidate
await redis.del(`dashboard:stats:user:${userId}:role:${role}`);
```

---

## Security

### Authentication

- **JWT Tokens**: Signed with `NEXTAUTH_SECRET` or `AUTH_SECRET`
- **Token Expiration**: 30 days
- **Token Validation**: On every request
- **Session Cookies**: HTTP-only, secure (web)

### Authorization

- **Role-Based Access Control (RBAC)**: Check user role
- **Resource-Level Permissions**: Check ownership
- **API-Level Permissions**: Middleware checks

### Input Validation

- **Zod Schemas**: Validate all inputs
- **Sanitization**: Sanitize user inputs
- **Type Safety**: TypeScript for type safety

### Rate Limiting

- **Per User**: Limit requests per user (planned)
- **Per IP**: Limit requests per IP (planned)
- **Per Endpoint**: Different limits for different endpoints (planned)

### CORS

- **Mobile App**: No CORS needed (same origin)
- **Web App**: CORS configured for web app domain

---

## Database Architecture

### Prisma Schema

**Key Models:**

- `User`: User accounts
- `Task`: Tasks
- `DailyTodo`: Daily todos
- `Attendance`: Attendance records
- `Shoot`: Shoots/events
- `Team`: Teams
- `Client`: Clients
- `Notification`: Notifications
- `LeaveRequest`: Leave requests
- `Reel`: Video reels
- `Topic`: Topics
- `ActivityLog`: Activity logs

### Database Queries

**Optimization:**

- Use `select` to fetch only needed fields
- Use `include` for relations
- Use indexes for frequently queried fields
- Use pagination for large datasets

**Example:**

```typescript
const tasks = await prisma.task.findMany({
  where: { assigneeId: userId },
  select: {
    id: true,
    title: true,
    status: true,
    assignee: {
      select: {
        id: true,
        name: true,
      },
    },
  },
  take: limit,
  skip: skip,
  orderBy: { createdAt: "desc" },
});
```

---

## API Versioning

### Current Version

- **Version**: 1.0
- **Format**: Included in `meta.version`

### Future Versioning

- **URL-based**: `/api/mobile/v2/...`
- **Header-based**: `X-API-Version: 2.0`
- **Backward Compatibility**: Maintain old versions

---

## Monitoring & Logging

### Logging

- **Request Logging**: Log all mobile requests with metadata
- **Error Logging**: Log all errors with stack traces
- **Performance Logging**: Log slow queries

### Monitoring

- **Error Rates**: Monitor error rates per endpoint
- **Response Times**: Monitor response times
- **Usage Metrics**: Track API usage

### Analytics

- **Google Analytics**: Track mobile vs web
- **Custom Analytics**: Track specific events
- **User Behavior**: Track user actions

---

## Request Tracking

### Path-Based Tracking

- All mobile requests go through `/api/mobile/*`
- Easy to identify in logs

### Header-Based Tracking

**Required Headers:**

- `Authorization: Bearer <token>`
- `X-Platform: mobile`

**Optional Headers:**

- `X-App-Version`: App version (e.g., "1.0.0")
- `X-Device-Type`: Device type ("ios" or "android")
- `X-Device-ID`: Unique device identifier
- `X-Request-ID`: Unique request identifier (for tracing)

### Logging Format

```typescript
{
  platform: "mobile",
  path: "/api/mobile/tasks",
  method: "GET",
  appVersion: "1.0.0",
  deviceType: "ios",
  deviceId: "device-123",
  requestId: "req-456",
  userId: "user-789",
  timestamp: "2024-12-01T00:00:00.000Z"
}
```

---

## Best Practices

### For Mobile App Developers

1. **Always include required headers** in all requests
2. **Handle token expiration** gracefully (redirect to login)
3. **Implement retry logic** for failed requests
4. **Cache responses** when appropriate
5. **Use pagination** for large lists
6. **Handle errors** with user-friendly messages
7. **Track request IDs** for debugging

### For Backend Developers

1. **Always validate inputs** using Zod schemas
2. **Check permissions** before processing requests
3. **Log all mobile requests** with metadata
4. **Use standardized response format**
5. **Handle errors gracefully** with proper error codes
6. **Publish to Redis** for real-time updates
7. **Cache frequently accessed data**

---

## Next Steps

1. ✅ Mobile authentication endpoint
2. ✅ Dashboard stats endpoint
3. ✅ Tasks endpoints (CRUD)
4. ✅ Daily todos endpoints (CRUD)
5. ✅ Shoots endpoints (list, upcoming)
6. ✅ Clients endpoint (list)
7. ⏳ Notifications endpoints
8. ⏳ Attendance endpoints
9. ⏳ User profile endpoints
10. ⏳ Real-time SSE streams for mobile

---

**Last Updated**: December 2024  
**Status**: Comprehensive Documentation Complete  
**Version**: 2.0
