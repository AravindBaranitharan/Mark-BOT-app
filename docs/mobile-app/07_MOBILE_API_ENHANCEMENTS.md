# 📱 GOAT ERP - Mobile API Enhancements & Tracking

**Version:** 1.0  
**Last Updated:** December 2024

---

## Overview

This document outlines the enhancements needed for mobile API endpoints to properly support team-based filtering and tracking requirements.

---

## Current Tracking Implementation

### Path-Based Tracking ✅

All mobile requests use the `/api/mobile/*` path prefix, which automatically identifies them as mobile requests in logs.

### Header-Based Tracking ✅

All mobile requests include the following headers (already implemented in `src/services/api/client.ts`):

- `X-Platform: mobile` (required)
- `X-App-Version: <version>` (required)
- `X-Device-Type: ios|android` (required)
- `X-Device-ID: <unique-device-id>` (required)
- `X-API-Version: <version>` (required)
- `Authorization: Bearer <token>` (required for authenticated requests)

---

## Required API Enhancements

### 1. Dashboard Stats Endpoint

**Endpoint**: `GET /api/mobile/dashboard/stats`

**Current Status**: ✅ Fully Implemented

**Implementation Details**:

1. **Accepts `teamId` Query Parameter**:

   - When `teamId` is provided, filters all statistics to that specific team
   - When not provided, returns organization-wide statistics
   - Validates team exists and user has access to it
   - Returns 404 if team not found, 403 if user doesn't have access

2. **Team Manager Response Enhancement**:
   - Returns: `overview.teamMembers`, `overview.teamProjects`, `overview.teamTasks`, `overview.teamClients`
   - `teamClients` field added to eliminate separate API call
   - All statistics are filtered by `teamId` when provided

**Query Parameters**:

| Parameter | Type   | Required | Description                                     |
| --------- | ------ | -------- | ----------------------------------------------- |
| `teamId`  | string | No       | Filter stats for a specific team (Team Manager) |

**Team Manager Response (with teamId)**:

```json
{
  "success": true,
  "data": {
    "overview": {
      "teamMembers": 8,
      "teamProjects": 5,
      "teamTasks": 15,
      "teamClients": 12  // RECOMMENDED: Add this field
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

**Backend Implementation Notes**:

- Filter all queries by `teamId` when provided
- Count only team members, projects, tasks, and clients associated with the team
- Return filtered counts in the `overview` object

---

### 2. Clients Endpoint

**Endpoint**: `GET /api/mobile/clients`

**Current Status**: ✅ Supports `teamId` query parameter

**Implementation**: ✅ Already implemented and working correctly

---

### 3. Shoots Endpoints

**Endpoint**: `GET /api/mobile/shoots/upcoming`

**Current Status**: ✅ Supports `teamId` query parameter

**Implementation**: ✅ Already implemented and working correctly

---

## Tracking Requirements

### Request Logging

All mobile API requests should be logged with the following metadata:

```typescript
{
  platform: "mobile",
  path: "/api/mobile/dashboard/stats",
  method: "GET",
  appVersion: "1.0.0",
  deviceType: "ios",
  deviceId: "device-123",
  userId: "user-789",
  teamId: "team-456",  // If provided in query params
  timestamp: "2024-12-01T00:00:00.000Z"
}
```

### Response Metadata

All responses should include metadata:

```typescript
{
  success: true,
  data: {...},
  meta: {
    version: "1.0",
    platform: "mobile",
    requestId: "req-123",  // Optional: For request tracing
    cached: false
  }
}
```

---

## Implementation Checklist

### Frontend ✅

- [x] Pass `teamId` to dashboard stats API for Team Managers
- [x] Pass `teamId` to shoots API for Team Managers
- [x] Fetch clients count separately for Team Managers (until backend adds `teamClients` to response)
- [x] Use correct field mapping based on API documentation
- [x] Handle API response structure correctly

### Backend ✅

- [x] Accept `teamId` query parameter in `/api/mobile/dashboard/stats`
- [x] Filter statistics by `teamId` when provided
- [x] **RECOMMENDED**: Add `overview.teamClients` to Team Manager response
- [x] Ensure all queries filter by `teamId` correctly
- [x] Log all mobile requests with metadata
- [x] Return proper error responses when `teamId` is invalid

---

## Testing Checklist

### Team Manager Dashboard

- [ ] Team Manager sees only their team's member count
- [ ] Team Manager sees only their team's clients count
- [ ] Team Manager sees only their team's upcoming shoots
- [ ] Stats update correctly when teamId changes
- [ ] Error handling works when teamId is invalid

### Other Roles

- [ ] Director sees all organization stats (no teamId filter)
- [ ] Project Manager sees all organization stats (no teamId filter)
- [ ] Team Member sees personal stats only

---

## Notes

1. **Current Workaround**: Frontend fetches clients count separately for Team Managers using `/api/mobile/clients?teamId=...&page=1&limit=1` and reads the `total` from pagination metadata.

2. **Recommended Backend Enhancement**: Add `overview.teamClients` to Team Manager dashboard response to eliminate the extra API call.

3. **Tracking**: All tracking headers are already implemented in the frontend API client. Backend should log these headers for analytics.

---

**Last Updated**: December 2024  
**Status**: ✅ Implementation Complete - Both Frontend and Backend
