# GOAT ERP API Documentation

**Version:** 2.20  
**Base URL:**

- Development: `http://localhost:3000/api`
- Production: `https://your-domain.com/api`  
  **Last Updated:** December 2024

---

## Table of Contents

1. [Authentication](#authentication)
2. [General Information](#general-information)
3. [Error Handling](#error-handling)
4. [API Endpoints](#api-endpoints)
   - [Authentication](#authentication-endpoints)
   - [Dashboard](#dashboard-endpoints)
   - [Attendance](#attendance-endpoints)
   - [Tasks](#tasks-endpoints)
   - [Daily Todos](#daily-todos-endpoints)
   - [Notifications](#notifications-endpoints)
   - [Shoots](#shoots-endpoints)
   - [Clients](#clients-endpoints)
   - [Teams](#teams-endpoints)
   - [Leave Requests](#leave-requests-endpoints)
   - [Staff](#staff-endpoints)
   - [Real-time Streams (SSE)](#real-time-streams-sse)
5. [Data Models](#data-models)
6. [Role-Based Access Control](#role-based-access-control)

---

## Authentication

### Overview

The API uses **NextAuth.js** with JWT-based sessions. All authenticated requests require a session cookie or Bearer token.

### Authentication Flow

1. **Login**: `POST /api/auth/[...nextauth]` (NextAuth endpoint)
2. **Session**: Session is maintained via HTTP-only cookies (web) or Bearer token (mobile)
3. **Authorization**: Include session cookie or `Authorization: Bearer <token>` header

### Mobile App Authentication

For mobile applications, use the dedicated mobile login endpoint:

1. **Mobile Login Request**:

   ```http
   POST /api/auth/mobile/login
   Content-Type: application/json

   {
     "email": "user@example.com",
     "password": "password123"
   }
   ```

2. **Response**:

   ```json
   {
     "success": true,
     "data": {
       "token": "jwt-token-here",
       "user": {
         "id": "user-id",
         "email": "user@example.com",
         "name": "User Name",
         "role": "TEAM_MEMBER",
         "avatar": "avatar-url"
       },
       "expiresAt": "2024-12-31T23:59:59.000Z"
     }
   }
   ```

3. **Store Token**: Save the token securely (use `react-native-keychain` or `@react-native-async-storage/async-storage`)

4. **Subsequent Requests**: Include the token in the `Authorization` header:
   ```http
   Authorization: Bearer <token>
   ```

**Note:** The token expires in 30 days. Handle token expiration and refresh logic in your mobile app.

---

## General Information

### Request Format

- **Content-Type**: `application/json` for POST/PATCH/PUT requests
- **Accept**: `application/json`

### Response Format

All responses follow this structure:

```json
{
  "success": true|false,
  "data": {...} | [...],
  "error": "Error message" (only if success is false)
}
```

### HTTP Status Codes

- `200` - Success
- `201` - Created
- `400` - Bad Request (validation error)
- `401` - Unauthorized (not authenticated)
- `403` - Forbidden (insufficient permissions)
- `404` - Not Found
- `500` - Internal Server Error

---

## Error Handling

### Error Response Format

```json
{
  "success": false,
  "error": "Error message describing what went wrong"
}
```

### Common Error Scenarios

1. **Unauthorized (401)**: User not authenticated
2. **Forbidden (403)**: User lacks required permissions
3. **Bad Request (400)**: Invalid input data or validation error
4. **Not Found (404)**: Resource doesn't exist
5. **Internal Server Error (500)**: Server-side error

---

## API Endpoints

### Authentication Endpoints

#### Mobile Login (Recommended for Mobile Apps)

```http
POST /api/auth/mobile/login
Content-Type: application/json
```

**Request Body:**

```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "token": "jwt-token-here",
    "user": {
      "id": "user-id",
      "email": "user@example.com",
      "name": "User Name",
      "role": "TEAM_MEMBER",
      "avatar": "avatar-url"
    },
    "expiresAt": "2024-12-31T23:59:59.000Z"
  }
}
```

**Note:** This endpoint is specifically designed for mobile apps and returns a JWT token that should be stored securely and included in the `Authorization: Bearer <token>` header for all subsequent requests. The token expires in 30 days.

---

#### Register User

```http
POST /api/auth/register
Content-Type: application/json
```

**Request Body:**

```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "password": "password123",
  "role": "TEAM_MEMBER"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "user-id",
    "name": "John Doe",
    "email": "john@example.com",
    "role": "TEAM_MEMBER"
  },
  "message": "User created successfully"
}
```

**Roles:** `UNASSIGNED`, `DIRECTOR`, `PROJECT_MANAGER`, `TEAM_MANAGER`, `TEAM_MEMBER`, `CLIENT`, `ACCOUNTANT`

---

#### Change Password

```http
POST /api/auth/change-password
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "oldPassword": "oldpassword",
  "newPassword": "newpassword123"
}
```

**Response:**

```json
{
  "success": true,
  "message": "Password changed successfully"
}
```

**Note:** Both `oldPassword` and `currentPassword` are accepted for backward compatibility. The old password is validated before allowing the change.

---

### Dashboard Endpoints

#### Get Dashboard Statistics

```http
GET /api/dashboard/stats
Authorization: Bearer <token>
```

**Response Format:** The response structure varies based on user role.

**For Directors:**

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
    "charts": {
      "revenueByMonth": [...],
      "projectStatus": [...],
      "clientSatisfaction": [...]
    }
  }
}
```

**For Project Managers:**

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
    "charts": {
      "taskStatus": [...],
      "projectProgress": [...]
    }
  }
}
```

**For Team Managers:**

```json
{
  "success": true,
  "data": {
    "overview": {
      "teamMembers": 8,
      "teamProjects": 5,
      "teamTasks": 15
    },
    "teamMembers": [...],
    "teamProjects": [...],
    "teamTasks": [...],
    "teamPerformance": {...},
    "charts": {
      "teamWorkload": [...],
      "teamProductivity": [...]
    }
  }
}
```

**For Team Members:**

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
    "charts": {
      "taskProgress": [...],
      "productivity": [...]
    }
  }
}
```

---

### Attendance Endpoints

#### Get Attendance Records

```http
GET /api/attendance?startDate=2024-01-01T00:00:00.000Z&endDate=2024-01-31T23:59:59.999Z&userId=user-id&calendarOnly=true
Authorization: Bearer <token>
```

**Query Parameters:**

- `startDate` (optional): ISO 8601 date string
- `endDate` (optional): ISO 8601 date string
- `userId` (optional): User ID (admins only)
- `allUsers` (optional): `true` to fetch all users (admins only)
- `calendarOnly` (optional): `true` for optimized calendar query

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "attendance-id",
      "userId": "user-id",
      "date": "2024-01-15T00:00:00.000Z",
      "status": "PRESENT",
      "checkInTime": "2024-01-15T09:00:00.000Z",
      "checkOutTime": "2024-01-15T18:00:00.000Z",
      "notes": "Optional notes",
      "user": {
        "id": "user-id",
        "name": "John Doe",
        "email": "john@example.com"
      }
    }
  ]
}
```

**Status Values:** `PRESENT`, `ABSENT`, `LEAVE`, `WORK_FROM_HOME`, `HOLIDAY`

---

#### Create/Update Attendance

```http
POST /api/attendance
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "date": "2024-01-15T00:00:00.000Z",
  "status": "PRESENT",
  "checkInTime": "2024-01-15T09:00:00.000Z",
  "checkOutTime": "2024-01-15T18:00:00.000Z",
  "notes": "Optional notes",
  "userId": "user-id" // Optional, for admins
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "attendance-id",
    "userId": "user-id",
    "date": "2024-01-15T00:00:00.000Z",
    "status": "PRESENT",
    "checkInTime": "2024-01-15T09:00:00.000Z",
    "checkOutTime": "2024-01-15T18:00:00.000Z"
  }
}
```

---

#### Update Attendance

```http
PATCH /api/attendance/[id]
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "status": "PRESENT",
  "checkInTime": "2024-01-15T09:00:00.000Z",
  "checkOutTime": "2024-01-15T18:00:00.000Z",
  "notes": "Updated notes"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "attendance-id",
    "status": "PRESENT",
    "checkInTime": "2024-01-15T09:00:00.000Z",
    "checkOutTime": "2024-01-15T18:00:00.000Z"
  }
}
```

---

#### Delete Attendance

```http
DELETE /api/attendance/[id]
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "message": "Attendance record deleted"
}
```

---

#### Get Attendance Statistics

```http
GET /api/attendance/stats?userId=user-id&startDate=2024-01-01T00:00:00.000Z&endDate=2024-01-31T23:59:59.999Z
Authorization: Bearer <token>
```

**Query Parameters:**

- `userId` (optional): User ID (admins can view any user)
- `startDate` (optional): ISO 8601 date string
- `endDate` (optional): ISO 8601 date string

**Response:**

```json
{
  "success": true,
  "data": {
    "totalDays": 22,
    "present": 18,
    "absent": 2,
    "leave": 1,
    "workFromHome": 1,
    "holiday": 0,
    "attendancePercentage": 81.82,
    "startDate": "2024-01-01T00:00:00.000Z",
    "endDate": "2024-01-31T23:59:59.999Z"
  }
}
```

---

### Tasks Endpoints

#### Get Tasks

```http
GET /api/tasks?assigneeId=user-id&projectId=project-id
Authorization: Bearer <token>
```

**Query Parameters:**

- `assigneeId` (optional): Filter by assignee
- `projectId` (optional): Filter by project

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "task-id",
      "title": "Task Title",
      "description": "Task description",
      "status": "IN_PROGRESS",
      "assigneeId": "user-id",
      "projectId": "project-id",
      "assignee": {
        "id": "user-id",
        "name": "John Doe"
      },
      "creator": {
        "id": "creator-id",
        "name": "Jane Smith"
      }
    }
  ]
}
```

**Status Values:** `TODO`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`

---

#### Get Single Task

```http
GET /api/tasks/[id]
Authorization: Bearer <token>
```

**Response:**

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
    "dueDate": "2024-01-31T23:59:59.999Z",
    "assignee": {
      "id": "user-id",
      "name": "John Doe"
    },
    "creator": {
      "id": "creator-id",
      "name": "Jane Smith"
    },
    "project": {
      "id": "project-id",
      "name": "Project Name"
    },
    "createdAt": "2024-01-15T10:00:00.000Z",
    "updatedAt": "2024-01-15T10:00:00.000Z"
  }
}
```

---

#### Create Task

```http
POST /api/tasks
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "title": "Task Title",
  "description": "Task description",
  "status": "TODO",
  "assigneeId": "user-id",
  "projectId": "project-id",
  "dueDate": "2024-01-31T23:59:59.999Z"
}
```

**Response:**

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
    "dueDate": "2024-01-31T23:59:59.999Z",
    "createdAt": "2024-01-15T10:00:00.000Z"
  }
}
```

---

#### Update Task

```http
PATCH /api/tasks/[id]
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "title": "Updated Title",
  "status": "IN_PROGRESS",
  "assigneeId": "new-user-id"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "task-id",
    "title": "Updated Title",
    "status": "IN_PROGRESS"
  }
}
```

---

#### Delete Task

```http
DELETE /api/tasks/[id]
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "message": "Task deleted successfully"
}
```

---

### Daily Todos Endpoints

#### Get Daily Todos

```http
GET /api/daily-todos?teamId=team-id&date=2024-01-15
Authorization: Bearer <token>
```

**Query Parameters:**

- `teamId` (required): Team ID
- `date` (optional): ISO date string (YYYY-MM-DD)

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "todo-id",
      "title": "Todo Title",
      "description": "Todo description",
      "date": "2024-01-15T00:00:00.000Z",
      "deadlineType": "editing",
      "status": "PENDING",
      "topic": "Topic Name",
      "teamId": "team-id",
      "assignedToId": "user-id",
      "assignedTo": {
        "id": "user-id",
        "name": "John Doe",
        "email": "john@example.com",
        "isActive": true
      },
      "createdBy": {
        "id": "creator-id",
        "name": "Jane Smith"
      },
      "shootStage": {
        "id": "stage-id",
        "shoot": {
          "id": "shoot-id",
          "name": "Shoot Name",
          "client": {
            "id": "client-id",
            "name": "Client Name"
          }
        }
      }
    }
  ]
}
```

**Deadline Types:** `pre-production`, `production`, `post-production`, `editing`, `delivery`  
**Status Values:** `PENDING`, `IN_PROGRESS`, `QC`, `COMPLETED`

---

#### Create Daily Todo

```http
POST /api/daily-todos
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "title": "Todo Title",
  "description": "Todo description",
  "date": "2024-01-15T00:00:00.000Z",
  "deadlineType": "editing",
  "teamId": "team-id",
  "assignedToId": "user-id",
  "shootId": "shoot-id",
  "shootStageId": "stage-id",
  "topic": "Topic Name"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "todo-id",
    "title": "Todo Title",
    "date": "2024-01-15T00:00:00.000Z",
    "status": "PENDING"
  }
}
```

---

#### Update Daily Todo

```http
PATCH /api/daily-todos/[id]
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "status": "COMPLETED",
  "title": "Updated Title"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "todo-id",
    "status": "COMPLETED"
  }
}
```

---

#### Delete Daily Todo

```http
DELETE /api/daily-todos/[id]
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "message": "Daily todo deleted successfully"
}
```

---

### Notifications Endpoints

#### Get Notifications

```http
GET /api/notifications
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "notification-id",
      "userId": "user-id",
      "message": "New task assigned to you",
      "type": "TASK_ASSIGNED",
      "read": false,
      "createdAt": "2024-01-15T10:00:00.000Z",
      "metadata": {
        "taskId": "task-id",
        "assignedBy": "assigner-id"
      }
    }
  ]
}
```

**Notification Types:** `TASK_ASSIGNED`, `TASK_UPDATED`, `TASK_DELETED`, `TODO_ASSIGNED`, `TODO_UPDATED`, `TODO_DELETED`, `LEAVE_APPROVED`, `LEAVE_REJECTED`

---

#### Mark Notification as Read

```http
POST /api/notifications/[id]/read
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "message": "Notification marked as read"
}
```

---

#### Mark All Notifications as Read

```http
POST /api/notifications/read-all
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "message": "All notifications marked as read"
}
```

---

#### Delete Notification

```http
DELETE /api/notifications/[id]
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "message": "Notification deleted"
}
```

---

### Shoots Endpoints

#### Get Shoots

```http
GET /api/shoots?startDate=2024-01-01&endDate=2024-01-31&clientId=client-id&teamId=team-id
Authorization: Bearer <token>
```

**Query Parameters:**

- `startDate` (optional): Start date for date range filter (ISO date string: `YYYY-MM-DD` or full ISO 8601)
- `endDate` (optional): End date for date range filter (ISO date string: `YYYY-MM-DD` or full ISO 8601)
- `clientId` (optional): Filter by client
- `teamId` (optional): Filter by team
- `status` (optional): Filter by status

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "shoot-id",
      "title": "Shoot Title",
      "date": "2024-02-01T00:00:00.000Z",
      "location": "Location Name",
      "shootType": "indoor",
      "duration": "2 hours",
      "timeSlot": "09:00-11:00",
      "status": "scheduled",
      "clientId": "client-id",
      "teamId": "team-id",
      "client": {
        "id": "client-id",
        "name": "Client Name",
        "email": "client@example.com"
      },
      "team": {
        "id": "team-id",
        "name": "Team Name"
      },
      "shootStages": [
        {
          "id": "stage-id",
          "stage": "script_writing",
          "status": "completed",
          "dueDate": "2024-02-01T00:00:00.000Z"
        }
      ],
      "notes": "Optional notes",
      "createdAt": "2024-01-15T10:00:00.000Z",
      "updatedAt": "2024-01-15T10:00:00.000Z"
    }
  ]
}
```

**Status Values:** `scheduled`, `completed`, `cancelled`, `postponed` (lowercase strings)

**Note:** Date format accepts both `YYYY-MM-DD` (date-only) and full ISO 8601 format. Date-only format is recommended for simplicity.

---

#### Get Single Shoot

```http
GET /api/shoots/[id]
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "shoot-id",
    "title": "Shoot Title",
    "date": "2024-02-01T00:00:00.000Z",
    "location": "Location Name",
    "shootType": "indoor",
    "duration": "2 hours",
    "timeSlot": "09:00-11:00",
    "status": "scheduled",
    "clientId": "client-id",
    "teamId": "team-id",
    "client": {
      "id": "client-id",
      "name": "Client Name"
    },
    "team": {
      "id": "team-id",
      "name": "Team Name"
    },
    "shootStages": [...],
    "assets": [...],
    "notes": "Optional notes"
  }
}
```

---

#### Create Shoot

```http
POST /api/shoots
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "title": "Shoot Title",
  "date": "2024-02-01T00:00:00.000Z",
  "location": "Location Name",
  "shootType": "indoor",
  "duration": "2 hours",
  "timeSlot": "09:00-11:00",
  "clientId": "client-id",
  "teamId": "team-id",
  "status": "scheduled"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "shoot-id",
    "title": "Shoot Title",
    "date": "2024-02-01T00:00:00.000Z",
    "status": "scheduled"
  }
}
```

---

#### Update Shoot

```http
PATCH /api/shoots/[id]
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "title": "Updated Shoot Title",
  "date": "2024-02-05T00:00:00.000Z",
  "status": "completed",
  "location": "New Location"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "shoot-id",
    "name": "Updated Shoot Name",
    "status": "COMPLETED"
  }
}
```

---

#### Delete Shoot

```http
DELETE /api/shoots/[id]
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "message": "Shoot deleted successfully"
}
```

---

### Clients Endpoints

#### Get Clients

```http
GET /api/clients
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "client-id",
      "name": "Client Name",
      "email": "client@example.com",
      "phone": "+1234567890",
      "status": "ACTIVE",
      "createdAt": "2024-01-01T00:00:00.000Z"
    }
  ]
}
```

---

#### Create Client

```http
POST /api/clients
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "name": "Client Name",
  "email": "client@example.com",
  "phone": "+1234567890"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "client-id",
    "name": "Client Name",
    "email": "client@example.com",
    "status": "ACTIVE"
  }
}
```

---

#### Update Client

```http
PATCH /api/clients/[id]
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "name": "Updated Client Name",
  "email": "newemail@example.com"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "client-id",
    "name": "Updated Client Name"
  }
}
```

---

### Teams Endpoints

#### Get Teams

```http
GET /api/teams
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "team-id",
      "name": "Team Name",
      "type": "PRODUCTION",
      "members": [
        {
          "id": "member-id",
          "user": {
            "id": "user-id",
            "name": "John Doe",
            "email": "john@example.com"
          },
          "role": "TEAM_MANAGER"
        }
      ]
    }
  ]
}
```

---

#### Get Team Details

```http
GET /api/teams/[id]
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "team-id",
    "name": "Team Name",
    "type": "PRODUCTION",
    "members": [...],
    "clients": [...]
  }
}
```

---

### Leave Requests Endpoints

#### Get Leave Requests

```http
GET /api/leave-requests?status=PENDING&userId=user-id
Authorization: Bearer <token>
```

**Query Parameters:**

- `status` (optional): `PENDING`, `APPROVED`, `REJECTED`
- `userId` (optional): Filter by user

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "leave-id",
      "userId": "user-id",
      "startDate": "2024-02-01T00:00:00.000Z",
      "endDate": "2024-02-05T00:00:00.000Z",
      "reason": "Vacation",
      "status": "PENDING",
      "user": {
        "id": "user-id",
        "name": "John Doe"
      }
    }
  ]
}
```

---

#### Create Leave Request

```http
POST /api/leave-requests
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "startDate": "2024-02-01T00:00:00.000Z",
  "endDate": "2024-02-05T00:00:00.000Z",
  "reason": "Vacation"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "leave-id",
    "startDate": "2024-02-01T00:00:00.000Z",
    "endDate": "2024-02-05T00:00:00.000Z",
    "status": "PENDING"
  }
}
```

---

#### Approve/Reject Leave Request

```http
POST /api/leave-requests/[id]/approve
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "approved": true,
  "comments": "Approved"
}
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "leave-id",
    "status": "APPROVED"
  }
}
```

---

#### Get Leave Balance

```http
GET /api/leave-balance?userId=user-id
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "data": {
    "totalLeaves": 20,
    "usedLeaves": 5,
    "remainingLeaves": 15,
    "pendingLeaves": 2
  }
}
```

---

### Staff Endpoints

#### Get Staff Members

```http
GET /api/staff
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "user-id",
      "name": "John Doe",
      "email": "john@example.com",
      "role": "TEAM_MEMBER",
      "isActive": true,
      "position": "Editor"
    }
  ]
}
```

---

#### Get Staff Member Details

```http
GET /api/staff/[id]
Authorization: Bearer <token>
```

**Response:**

```json
{
  "success": true,
  "data": {
    "id": "user-id",
    "name": "John Doe",
    "email": "john@example.com",
    "role": "TEAM_MEMBER",
    "isActive": true,
    "position": "Editor",
    "phone": "+1234567890"
  }
}
```

---

### Real-time Streams (SSE)

The API provides Server-Sent Events (SSE) streams for real-time updates. Connect to these endpoints to receive live updates.

#### Tasks Stream

```http
GET /api/tasks/stream
Authorization: Bearer <token>
Accept: text/event-stream
```

**Events:**

- `task:created` - New task created
- `task:updated` - Task updated
- `task:deleted` - Task deleted

**Event Format:**

```
event: task:created
data: {"id": "task-id", "title": "Task Title", ...}
```

---

#### Daily Todos Stream

```http
GET /api/daily-todos/stream?teamId=team-id
Authorization: Bearer <token>
Accept: text/event-stream
```

**Query Parameters:**

- `teamId` (required): Team ID to subscribe to

**Events:**

- `todo:created` - New todo created
- `todo:updated` - Todo updated
- `todo:deleted` - Todo deleted

---

#### Notifications Stream

```http
GET /api/notifications/stream
Authorization: Bearer <token>
Accept: text/event-stream
```

**Events:**

- `notification:new` - New notification received

**Event Format:**

```
event: notification:new
data: {"id": "notification-id", "message": "New task assigned", ...}
```

---

#### Attendance Stream

```http
GET /api/attendance/stream?userId=user-id
Authorization: Bearer <token>
Accept: text/event-stream
```

**Query Parameters:**

- `userId` (optional): User ID to subscribe to

**Events:**

- `attendance:created` - New attendance record
- `attendance:updated` - Attendance updated
- `attendance:deleted` - Attendance deleted

---

#### Shoots Stream

```http
GET /api/shoots/stream
Authorization: Bearer <token>
Accept: text/event-stream
```

**Events:**

- `shoot:created` - New shoot created
- `shoot:updated` - Shoot updated
- `shoot:deleted` - Shoot deleted

---

#### Clients Stream

```http
GET /api/clients/stream
Authorization: Bearer <token>
Accept: text/event-stream
```

**Events:**

- `client:created` - New client created
- `client:updated` - Client updated
- `client:deleted` - Client deleted

---

## Data Models

### User Model

```typescript
{
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  position?: string;
  phone?: string;
  avatar?: string;
  createdAt: Date;
  updatedAt: Date;
}
```

### Task Model

```typescript
{
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  assigneeId?: string;
  projectId?: string;
  dueDate?: Date;
  creatorId: string;
  createdAt: Date;
  updatedAt: Date;
}
```

### DailyTodo Model

```typescript
{
  id: string;
  title: string;
  description?: string;
  date: Date;
  deadlineType: DeadlineType;
  status: TodoStatus;
  topic?: string;
  teamId: string;
  assignedToId: string;
  shootId?: string;
  shootStageId?: string;
  createdAt: Date;
  updatedAt: Date;
}
```

### Attendance Model

```typescript
{
  id: string;
  userId: string;
  date: Date;
  status: AttendanceStatus;
  checkInTime?: Date;
  checkOutTime?: Date;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}
```

### Notification Model

```typescript
{
  id: string;
  userId: string;
  message: string;
  type: NotificationType;
  read: boolean;
  metadata?: object;
  createdAt: Date;
  updatedAt: Date;
}
```

---

## Role-Based Access Control

### Roles

- **DIRECTOR**: Full system access
- **PROJECT_MANAGER**: Management-level access
- **TEAM_MANAGER**: Team-specific access
- **TEAM_MEMBER**: Limited team access
- **CLIENT**: Client portal access (read-only)
- **ACCOUNTANT**: Financial access
- **UNASSIGNED**: No access

### Permission Matrix

| Action              | DIRECTOR | PROJECT_MANAGER | TEAM_MANAGER | TEAM_MEMBER | CLIENT |
| ------------------- | -------- | --------------- | ------------ | ----------- | ------ |
| View All Attendance | ✅       | ✅              | ❌           | ❌          | ❌     |
| View Own Attendance | ✅       | ✅              | ✅           | ✅          | ❌     |
| Create Tasks        | ✅       | ✅              | ✅           | ❌          | ❌     |
| Assign Tasks        | ✅       | ✅              | ✅           | ❌          | ❌     |
| View All Teams      | ✅       | ✅              | ✅           | ❌          | ❌     |
| View Own Team       | ✅       | ✅              | ✅           | ✅          | ❌     |
| Create Shoots       | ✅       | ✅              | ❌           | ❌          | ❌     |
| View Clients        | ✅       | ✅              | ✅           | ❌          | ✅     |
| Approve Leave       | ✅       | ✅              | ❌           | ❌          | ❌     |

---

## Mobile App Integration Guide

### 1. Authentication Setup

```typescript
// Example: React Native / Expo
import { API_BASE_URL } from "./config";

async function login(email: string, password: string) {
  const response = await fetch(`${API_BASE_URL}/auth/mobile/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
      password,
    }),
  });

  const data = await response.json();
  // Store token securely
  if (data.success && data.data.token) {
    await AsyncStorage.setItem("auth_token", data.data.token);
    await AsyncStorage.setItem("user_data", JSON.stringify(data.data.user));
  }
  return data;
}
```

### 2. Making Authenticated Requests

```typescript
async function fetchTasks() {
  const token = await AsyncStorage.getItem("sessionToken");

  const response = await fetch(`${API_BASE_URL}/tasks`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  return response.json();
}
```

### 3. Real-time Updates (SSE)

```typescript
// Example: React Native EventSource polyfill
import EventSource from "react-native-event-source";

function connectToNotificationsStream(token: string) {
  const eventSource = new EventSource(`${API_BASE_URL}/notifications/stream`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  eventSource.addEventListener("notification:new", (event) => {
    const notification = JSON.parse(event.data);
    // Handle new notification
    console.log("New notification:", notification);
  });

  return eventSource;
}
```

### 4. Error Handling

```typescript
async function handleApiRequest(requestFn: () => Promise<Response>) {
  try {
    const response = await requestFn();
    const data = await response.json();

    if (!response.ok) {
      if (response.status === 401) {
        // Redirect to login
        await AsyncStorage.removeItem("sessionToken");
        // Navigate to login screen
      } else if (response.status === 403) {
        throw new Error("Insufficient permissions");
      } else {
        throw new Error(data.error || "Request failed");
      }
    }

    return data;
  } catch (error) {
    console.error("API Error:", error);
    throw error;
  }
}
```

---

## Rate Limiting

Currently, there are no explicit rate limits, but excessive requests may be throttled. Implement client-side rate limiting for better user experience.

---

## Support

For API support or questions:

- Check the error message in the response
- Verify authentication token is valid
- Ensure user has required permissions
- Check request format matches documentation

---

**Last Updated:** December 2024  
**API Version:** 2.20
