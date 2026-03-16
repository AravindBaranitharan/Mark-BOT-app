# 🔧 GOAT ERP - Backend API Development Plan

**Version:** 1.0  
**Last Updated:** December 2024  
**Framework:** Next.js 14+ (App Router)  
**Database:** PostgreSQL (Prisma ORM)

---

## Table of Contents

1. [Overview](#overview)
2. [API Architecture](#api-architecture)
3. [Request Tracking](#request-tracking)
4. [Mobile-Specific Endpoints](#mobile-specific-endpoints)
5. [Development Phases](#development-phases)
6. [API Endpoints by Phase](#api-endpoints-by-phase)
7. [Authentication](#authentication)
8. [Pagination](#pagination)
9. [Error Handling](#error-handling)
10. [Real-Time Updates (SSE)](#real-time-updates-sse)
11. [Push Notifications](#push-notifications)
12. [Testing Strategy](#testing-strategy)

---

## Overview

### Purpose

This document outlines the backend API development plan for the GOAT ERP mobile application. All mobile-specific endpoints will be created under `/api/mobile/*` to ensure zero impact on the existing web application.

### Key Principles

1. **Separation of Concerns**: Mobile endpoints are separate from web endpoints
2. **Request Tracking**: All mobile requests are tracked via path (`/api/mobile/*`) and header (`X-Platform: mobile`)
3. **Zero Impact**: Web application functionality remains unchanged
4. **Consistent Response Format**: All mobile endpoints follow the same response structure
5. **Pagination**: All list endpoints support pagination
6. **Real-Time**: SSE support for real-time updates
7. **Push Notifications**: FCM and APNS support

---

## API Architecture

### Base URL Structure

```
Web Endpoints:    /api/*
Mobile Endpoints: /api/mobile/*
Auth Endpoints:   /api/auth/mobile/*
```

### Response Format

All mobile endpoints follow this structure:

```typescript
{
  success: boolean;
  data?: any;
  error?: string;
  meta?: {
    version: string;
    platform: "mobile";
    pagination?: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
  cached?: boolean; // If data is from cache
}
```

### Error Response Format

```typescript
{
  success: false;
  error: string;
  code?: string; // Error code for client handling
  meta?: {
    version: string;
    platform: "mobile";
  };
}
```

---

## Request Tracking

### Implementation Strategy (Option C)

**Path-Based Tracking**:
- All mobile requests go through `/api/mobile/*`
- Easy to identify in logs and analytics

**Header-Based Tracking**:
- All mobile requests include `X-Platform: mobile` header
- Additional metadata can be added via headers:
  - `X-Platform: mobile`
  - `X-App-Version: 1.0.0`
  - `X-Device-Type: ios|android`

### Analytics Integration

- **Google Analytics**: Track mobile vs web requests
- **Custom Logging**: Log all mobile requests with metadata
- **Monitoring**: Monitor mobile-specific endpoints separately

### Implementation

1. **Middleware**: Create middleware to log mobile requests
2. **Headers**: Mobile app includes `X-Platform: mobile` in all requests
3. **Analytics**: Track requests in Google Analytics
4. **Logging**: Log all mobile requests with full metadata

---

## Mobile-Specific Endpoints

### Authentication

#### `POST /api/auth/mobile/login`

**Status**: ✅ Implemented

**Purpose**: Mobile-specific login that returns JWT token

**Request**:
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response**:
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

---

### Dashboard

#### `GET /api/mobile/dashboard/stats`

**Status**: ✅ Implemented

**Purpose**: Get role-specific dashboard statistics

**Query Parameters**:
- None

**Response**: Role-specific dashboard stats

---

### Tasks

#### `GET /api/mobile/tasks`

**Status**: ✅ Implemented

**Purpose**: Get tasks list with pagination

**Query Parameters**:
- `page` (optional): Page number (default: 1)
- `limit` (optional): Items per page (default: 20)
- `assigneeId` (optional): Filter by assignee
- `projectId` (optional): Filter by project
- `status` (optional): Filter by status

**Response**:
```json
{
  "success": true,
  "data": [
    {
      "id": "task-id",
      "title": "Task Title",
      "description": "Task Description",
      "status": "TODO",
      "assigneeId": "user-id",
      "projectId": "project-id",
      "dueDate": "2024-12-31T23:59:59.000Z",
      "assignee": { ... },
      "creator": { ... },
      "project": { ... }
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

#### `GET /api/mobile/tasks/:id`

**Status**: ✅ Implemented

**Purpose**: Get single task details

#### `POST /api/mobile/tasks`

**Status**: ✅ Implemented

**Purpose**: Create new task

**Request**:
```json
{
  "title": "Task Title",
  "description": "Task Description",
  "status": "TODO",
  "assigneeId": "user-id",
  "projectId": "project-id",
  "dueDate": "2024-12-31T23:59:59.000Z"
}
```

#### `PATCH /api/mobile/tasks/:id`

**Status**: ✅ Implemented

**Purpose**: Update task

**Request**:
```json
{
  "status": "IN_PROGRESS",
  "title": "Updated Title"
}
```

#### `DELETE /api/mobile/tasks/:id`

**Status**: ✅ Implemented

**Purpose**: Delete task

---

### Daily Todos

#### `GET /api/mobile/daily-todos`

**Status**: ⏳ To Be Implemented

**Purpose**: Get daily todos with pagination

**Query Parameters**:
- `page` (optional): Page number
- `limit` (optional): Items per page
- `date` (optional): Filter by date (ISO string)
- `assigneeId` (optional): Filter by assignee

**Response**: Similar to tasks endpoint

#### `POST /api/mobile/daily-todos`

**Status**: ⏳ To Be Implemented

**Purpose**: Create daily todo

#### `PATCH /api/mobile/daily-todos/:id`

**Status**: ⏳ To Be Implemented

**Purpose**: Update daily todo

#### `DELETE /api/mobile/daily-todos/:id`

**Status**: ⏳ To Be Implemented

**Purpose**: Delete daily todo

---

### Attendance

#### `GET /api/mobile/attendance`

**Status**: ⏳ To Be Implemented

**Purpose**: Get attendance records

**Query Parameters**:
- `startDate` (required): Start date (ISO string)
- `endDate` (required): End date (ISO string)
- `userId` (optional): Filter by user (for managers)

**Response**:
```json
{
  "success": true,
  "data": [
    {
      "id": "attendance-id",
      "userId": "user-id",
      "date": "2024-12-01",
      "status": "PRESENT",
      "checkIn": "2024-12-01T09:00:00.000Z",
      "checkOut": "2024-12-01T18:00:00.000Z",
      "user": { ... }
    }
  ]
}
```

#### `POST /api/mobile/attendance`

**Status**: ⏳ To Be Implemented

**Purpose**: Mark attendance or check-in/check-out

**Request**:
```json
{
  "date": "2024-12-01",
  "status": "PRESENT",
  "checkIn": "2024-12-01T09:00:00.000Z"
}
```

#### `PATCH /api/mobile/attendance/:id`

**Status**: ⏳ To Be Implemented

**Purpose**: Update attendance (check-out)

**Request**:
```json
{
  "checkOut": "2024-12-01T18:00:00.000Z"
}
```

#### `GET /api/mobile/attendance/calendar`

**Status**: ⏳ To Be Implemented

**Purpose**: Get attendance calendar data

**Query Parameters**:
- `month` (required): Month (YYYY-MM)
- `userId` (optional): Filter by user

---

### Leave Requests

#### `GET /api/mobile/leave-requests`

**Status**: ⏳ To Be Implemented

**Purpose**: Get leave requests

**Query Parameters**:
- `page` (optional): Page number
- `limit` (optional): Items per page
- `status` (optional): Filter by status

#### `POST /api/mobile/leave-requests`

**Status**: ⏳ To Be Implemented

**Purpose**: Create leave request

**Request**:
```json
{
  "startDate": "2024-12-15",
  "endDate": "2024-12-17",
  "type": "CASUAL_LEAVE",
  "reason": "Personal work"
}
```

---

### Calendar & Shoots

#### `GET /api/mobile/calendar`

**Status**: ⏳ To Be Implemented

**Purpose**: Get calendar events

**Query Parameters**:
- `startDate` (required): Start date (ISO string)
- `endDate` (required): End date (ISO string)
- `teamId` (optional): Filter by team

**Response**:
```json
{
  "success": true,
  "data": [
    {
      "id": "shoot-id",
      "title": "Shoot Title",
      "date": "2024-12-15",
      "time": "10:00 AM",
      "client": { ... },
      "team": { ... },
      "status": "SCHEDULED"
    }
  ]
}
```

#### `GET /api/mobile/shoots`

**Status**: ⏳ To Be Implemented

**Purpose**: Get shoots list with pagination

**Query Parameters**:
- `page` (optional): Page number
- `limit` (optional): Items per page
- `date` (optional): Filter by date
- `teamId` (optional): Filter by team
- `clientId` (optional): Filter by client

#### `GET /api/mobile/shoots/:id`

**Status**: ⏳ To Be Implemented

**Purpose**: Get shoot details

---

### Teams

#### `GET /api/mobile/teams`

**Status**: ⏳ To Be Implemented

**Purpose**: Get teams list (role-based)

**Query Parameters**:
- `page` (optional): Page number
- `limit` (optional): Items per page

**Response**: Role-based teams list

#### `GET /api/mobile/teams/:id`

**Status**: ⏳ To Be Implemented

**Purpose**: Get team details

#### `GET /api/mobile/teams/:id/members`

**Status**: ⏳ To Be Implemented

**Purpose**: Get team members

#### `GET /api/mobile/teams/:id/clients`

**Status**: ⏳ To Be Implemented

**Purpose**: Get team clients

#### `GET /api/mobile/teams/:id/tasks`

**Status**: ⏳ To Be Implemented

**Purpose**: Get team tasks

---

### Notifications

#### `GET /api/mobile/notifications`

**Status**: ⏳ To Be Implemented

**Purpose**: Get notifications list

**Query Parameters**:
- `page` (optional): Page number
- `limit` (optional): Items per page
- `unreadOnly` (optional): Filter unread only

#### `PATCH /api/mobile/notifications/:id/read`

**Status**: ⏳ To Be Implemented

**Purpose**: Mark notification as read

#### `POST /api/mobile/notifications/register-device`

**Status**: ⏳ To Be Implemented

**Purpose**: Register device for push notifications

**Request**:
```json
{
  "deviceToken": "fcm-or-apns-token",
  "platform": "ios|android"
}
```

#### `GET /api/mobile/notifications/stream`

**Status**: ⏳ To Be Implemented

**Purpose**: SSE stream for real-time notifications

---

### User Profile

#### `GET /api/mobile/user/profile`

**Status**: ⏳ To Be Implemented

**Purpose**: Get user profile

#### `PATCH /api/mobile/user/profile`

**Status**: ⏳ To Be Implemented

**Purpose**: Update user profile

#### `POST /api/mobile/user/avatar`

**Status**: ⏳ To Be Implemented

**Purpose**: Update user avatar

#### `POST /api/mobile/user/change-password`

**Status**: ⏳ To Be Implemented

**Purpose**: Change password

**Request**:
```json
{
  "currentPassword": "current-password",
  "newPassword": "new-password"
}
```

---

## Development Phases

### Phase 1: Foundation (Week 1)

**Goal**: Set up mobile authentication and basic infrastructure

**Tasks**:
1. ✅ Mobile login endpoint (`POST /api/auth/mobile/login`)
2. ✅ Mobile dashboard stats endpoint (`GET /api/mobile/dashboard/stats`)
3. ✅ Request tracking middleware
4. ✅ Analytics integration
5. ✅ Error handling standardization

**Deliverables**:
- ✅ Mobile authentication working
- ✅ Request tracking implemented
- ✅ Basic dashboard stats endpoint

---

### Phase 2: Tasks & Todos (Week 2)

**Goal**: Implement task and todo management endpoints

**Tasks**:
1. ✅ Task CRUD endpoints (already implemented)
2. ⏳ Daily todos endpoints
3. ⏳ Pagination for all list endpoints
4. ⏳ Task filtering and search

**Deliverables**:
- ✅ Task endpoints with pagination
- ⏳ Daily todos endpoints
- ⏳ Proper pagination implementation

---

### Phase 3: Attendance (Week 3)

**Goal**: Implement attendance endpoints

**Tasks**:
1. ⏳ Attendance GET endpoint
2. ⏳ Attendance POST (mark attendance)
3. ⏳ Attendance PATCH (check-out)
4. ⏳ Attendance calendar endpoint
5. ⏳ Leave requests endpoints

**Deliverables**:
- ⏳ Attendance marking endpoints
- ⏳ Attendance calendar endpoint
- ⏳ Leave request endpoints

---

### Phase 4: Calendar & Shoots (Week 4)

**Goal**: Implement calendar and shoots endpoints

**Tasks**:
1. ⏳ Calendar events endpoint
2. ⏳ Shoots list endpoint
3. ⏳ Shoot detail endpoint
4. ⏳ Shoot filtering

**Deliverables**:
- ⏳ Calendar endpoint
- ⏳ Shoots endpoints with pagination

---

### Phase 5: Teams (Week 5)

**Goal**: Implement teams endpoints

**Tasks**:
1. ⏳ Teams list endpoint (role-based)
2. ⏳ Team detail endpoint
3. ⏳ Team members endpoint
4. ⏳ Team clients endpoint
5. ⏳ Team tasks endpoint

**Deliverables**:
- ⏳ Teams endpoints with role-based filtering

---

### Phase 6: Notifications & Real-Time (Week 6)

**Goal**: Implement notifications and real-time updates

**Tasks**:
1. ⏳ Notifications list endpoint
2. ⏳ Mark as read endpoint
3. ⏳ Device registration endpoint
4. ⏳ SSE stream endpoint
5. ⏳ Push notification service

**Deliverables**:
- ⏳ Notifications endpoints
- ⏳ SSE stream for real-time updates
- ⏳ Push notification setup

---

### Phase 7: Profile & Settings (Week 7)

**Goal**: Implement user profile endpoints

**Tasks**:
1. ⏳ User profile GET endpoint
2. ⏳ User profile PATCH endpoint
3. ⏳ Avatar upload endpoint
4. ⏳ Change password endpoint

**Deliverables**:
- ⏳ User profile endpoints
- ⏳ Avatar upload
- ⏳ Change password

---

## API Endpoints by Phase

### Phase 1 (Foundation) ✅

- ✅ `POST /api/auth/mobile/login`
- ✅ `GET /api/mobile/dashboard/stats`
- ✅ `GET /api/mobile/tasks`
- ✅ `GET /api/mobile/tasks/:id`
- ✅ `POST /api/mobile/tasks`
- ✅ `PATCH /api/mobile/tasks/:id`
- ✅ `DELETE /api/mobile/tasks/:id`

### Phase 2 (Tasks & Todos) ⏳

- ⏳ `GET /api/mobile/daily-todos`
- ⏳ `POST /api/mobile/daily-todos`
- ⏳ `PATCH /api/mobile/daily-todos/:id`
- ⏳ `DELETE /api/mobile/daily-todos/:id`

### Phase 3 (Attendance) ⏳

- ⏳ `GET /api/mobile/attendance`
- ⏳ `POST /api/mobile/attendance`
- ⏳ `PATCH /api/mobile/attendance/:id`
- ⏳ `GET /api/mobile/attendance/calendar`
- ⏳ `GET /api/mobile/leave-requests`
- ⏳ `POST /api/mobile/leave-requests`

### Phase 4 (Calendar & Shoots) ⏳

- ⏳ `GET /api/mobile/calendar`
- ⏳ `GET /api/mobile/shoots`
- ⏳ `GET /api/mobile/shoots/:id`

### Phase 5 (Teams) ⏳

- ⏳ `GET /api/mobile/teams`
- ⏳ `GET /api/mobile/teams/:id`
- ⏳ `GET /api/mobile/teams/:id/members`
- ⏳ `GET /api/mobile/teams/:id/clients`
- ⏳ `GET /api/mobile/teams/:id/tasks`

### Phase 6 (Notifications) ⏳

- ⏳ `GET /api/mobile/notifications`
- ⏳ `PATCH /api/mobile/notifications/:id/read`
- ⏳ `POST /api/mobile/notifications/register-device`
- ⏳ `GET /api/mobile/notifications/stream` (SSE)

### Phase 7 (Profile) ⏳

- ⏳ `GET /api/mobile/user/profile`
- ⏳ `PATCH /api/mobile/user/profile`
- ⏳ `POST /api/mobile/user/avatar`
- ⏳ `POST /api/mobile/user/change-password`

---

## Authentication

### JWT Token Structure

```typescript
{
  id: string;        // User ID
  email: string;     // User email
  name: string;      // User name
  role: string;      // User role
  sub: string;       // Subject (user ID)
  iat: number;       // Issued at
  exp: number;       // Expiration
}
```

### Token Expiration

- **Default**: 30 days
- **Refresh**: Not implemented (token re-issued on login)

### Authentication Middleware

All mobile endpoints use `getAuthenticatedUser` from `@/lib/auth/mobile-auth`:

```typescript
import { getAuthenticatedUser } from "@/lib/auth/mobile-auth";

export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  
  if (!user?.id) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }
  
  // ... rest of the endpoint
}
```

---

## Pagination

### Standard Pagination

All list endpoints support pagination:

**Query Parameters**:
- `page` (optional): Page number (default: 1)
- `limit` (optional): Items per page (default: 20, max: 100)

**Response Meta**:
```json
{
  "meta": {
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
    // ... other queries
  }),
  prisma.model.count({
    // ... same filters
  }),
]);

return NextResponse.json({
  success: true,
  data: items,
  meta: {
    version: "1.0",
    platform: "mobile",
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  },
});
```

---

## Error Handling

### Standard Error Responses

**401 Unauthorized**:
```json
{
  "success": false,
  "error": "Unauthorized",
  "code": "UNAUTHORIZED"
}
```

**400 Bad Request**:
```json
{
  "success": false,
  "error": "Invalid input data",
  "code": "VALIDATION_ERROR",
  "details": { ... }
}
```

**404 Not Found**:
```json
{
  "success": false,
  "error": "Resource not found",
  "code": "NOT_FOUND"
}
```

**500 Internal Server Error**:
```json
{
  "success": false,
  "error": "Internal server error",
  "code": "INTERNAL_ERROR"
}
```

### Error Codes

- `UNAUTHORIZED`: Authentication required
- `FORBIDDEN`: Insufficient permissions
- `VALIDATION_ERROR`: Invalid input data
- `NOT_FOUND`: Resource not found
- `CONFLICT`: Resource conflict (e.g., duplicate)
- `INTERNAL_ERROR`: Server error

---

## Real-Time Updates (SSE)

### SSE Endpoints

1. **Notifications Stream**: `/api/mobile/notifications/stream`
2. **Tasks Stream**: `/api/mobile/tasks/stream` (optional)
3. **Attendance Stream**: `/api/mobile/attendance/stream` (optional)

### Event Types

```typescript
{
  type: "notification" | "task" | "attendance";
  event: "created" | "updated" | "deleted";
  data: any;
}
```

### Implementation

Similar to existing web SSE endpoints, but using mobile authentication:

```typescript
export async function GET(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  
  if (!user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }
  
  const stream = new ReadableStream({
    async start(controller) {
      // Subscribe to Redis channels
      // Send events to client
    },
  });
  
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    },
  });
}
```

---

## Push Notifications

### Device Registration

**Endpoint**: `POST /api/mobile/notifications/register-device`

**Request**:
```json
{
  "deviceToken": "fcm-or-apns-token",
  "platform": "ios|android"
}
```

### Notification Types

1. **Task Assigned**: When a task is assigned
2. **Task Updated**: When a task is updated
3. **Task Deleted**: When a task is deleted
4. **Attendance Reminder**: Daily reminder
5. **Leave Request Status**: Approval/rejection

### Implementation

- Store device tokens in database
- Send notifications via FCM (Android) and APNS (iOS)
- Handle notification clicks and deep linking

---

## Testing Strategy

### Unit Tests

- Test authentication middleware
- Test pagination logic
- Test error handling
- Test data transformation

### Integration Tests

- Test authentication flow
- Test CRUD operations
- Test pagination
- Test error scenarios
- Test SSE connections

### API Testing

- Use Postman/Insomnia for manual testing
- Use Jest for automated API tests
- Test with different user roles
- Test pagination edge cases

---

## Next Steps

1. Review and approve this plan
2. Begin Phase 1 implementation
3. Set up request tracking
4. Implement pagination utility
5. Create endpoint templates

---

**Last Updated**: December 2024  
**Status**: Planning Complete - Ready for Implementation

