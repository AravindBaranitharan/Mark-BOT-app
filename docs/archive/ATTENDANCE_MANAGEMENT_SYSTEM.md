# Attendance Management System - Architecture & Database Design

## Overview

The Attendance Management System is a comprehensive solution for tracking employee attendance, leave requests, and permission requests. It supports real-time updates via Server-Sent Events (SSE) and provides role-based access control.

---

## Database Schema

### Attendance Model

```prisma
model Attendance {
  id            String           @id @default(cuid())
  userId        String
  date          DateTime         // Date of attendance (only date part matters)
  status        AttendanceStatus @default(PRESENT)
  checkInTime   DateTime?        // When user checked in
  checkOutTime  DateTime?        // When user checked out
  notes         String?          // Optional notes
  createdAt     DateTime         @default(now())
  updatedAt     DateTime         @updatedAt

  user          User             @relation(fields: [userId], references: [id], onDelete: Cascade)
  leaveRequestId String?
  leaveRequest  LeaveRequest?    @relation(fields: [leaveRequestId], references: [id], onDelete: SetNull)

  @@unique([userId, date]) // One attendance record per user per day
  @@index([userId, date])
  @@index([date])
  @@map("attendances")
}
```

**Key Features:**

- **Unique Constraint**: `[userId, date]` ensures only one attendance record per user per day
- **Indexes**: Optimized queries on `userId+date` and `date` alone
- **Relations**: Links to User and optional LeaveRequest
- **Cascade Delete**: When a user is deleted, their attendance records are automatically deleted

### Attendance Status Enum

```prisma
enum AttendanceStatus {
  PRESENT      // User is present
  ABSENT       // User is absent
  HALF_DAY     // User worked half day
  LEAVE        // User is on leave
  PERMISSION   // User has permission (late arrival, early departure, etc.)
  HOLIDAY      // Public holiday
}
```

---

## API Endpoints

### GET `/api/attendance`

**Purpose**: Fetch attendance records

**Query Parameters:**

- `startDate` (optional): Start date for date range filter
- `endDate` (optional): End date for date range filter
- `userId` (optional): Specific user ID (admin only)
- `allUsers` (optional): `"true"` to fetch all users' attendance for a date range (admin only)

**Authorization:**

- **Directors & Project Managers**: Can view any user's attendance or all users
- **Other Roles**: Can only view their own attendance

**Optimization:**

- **Before**: Made N API calls (one per user) - very slow
- **After**: Single API call with `allUsers=true` parameter - much faster

**Example Request:**

```typescript
// Fetch all users' attendance for a specific date
GET /api/attendance?startDate=2025-12-03T00:00:00Z&endDate=2025-12-03T23:59:59Z&allUsers=true
```

**Response:**

```json
{
  "success": true,
  "data": [
    {
      "id": "clx123...",
      "userId": "user123",
      "date": "2025-12-03T00:00:00Z",
      "status": "PRESENT",
      "checkInTime": "2025-12-03T09:00:00Z",
      "checkOutTime": "2025-12-03T18:00:00Z",
      "notes": null,
      "user": {
        "id": "user123",
        "name": "John Doe",
        "email": "john@example.com",
        "role": "TEAM_MEMBER"
      },
      "leaveRequest": null
    }
  ]
}
```

### POST `/api/attendance`

**Purpose**: Create or update attendance record

**Request Body:**

```json
{
  "date": "2025-12-03T00:00:00Z",
  "status": "PRESENT",
  "checkInTime": "2025-12-03T09:00:00Z", // optional
  "checkOutTime": "2025-12-03T18:00:00Z", // optional
  "notes": "Work from home", // optional
  "leaveRequestId": "leave123", // optional
  "targetUserId": "user123" // optional, for admins to mark attendance for others
}
```

**Business Logic:**

1. Normalizes date to start of day (ignores time component)
2. Checks if attendance record exists using unique constraint `[userId, date]`
3. If exists: Updates the record
4. If not exists: Creates new record
5. Publishes SSE event for real-time updates
6. Returns the created/updated attendance record

**Validation:**

- Date and status are required
- Status must be valid `AttendanceStatus` enum value
- Check-out time must be after check-in time (if both provided)
- Leave request must exist and be approved (if provided)

---

## Frontend Implementation

### Date Selection Flow

1. **User clicks date on calendar**

   ```typescript
   onDateSelect={(date) => {
     setSelectedDate(date);
     setSelectedDateAttendances([]); // Clear previous data immediately
   }}
   ```

2. **useEffect triggers fetchDateAttendance**

   ```typescript
   useEffect(() => {
     if (selectedDate && isAdmin) {
       fetchDateAttendance(); // Single optimized API call
     }
   }, [selectedDate, isAdmin, status, users]);
   ```

3. **Optimized API Call**

   ```typescript
   const params = new URLSearchParams({
     startDate: dateStart.toISOString(),
     endDate: dateEnd.toISOString(),
     allUsers: "true", // Fetch all users in one query
   });
   const response = await fetch(`/api/attendance?${params.toString()}`);
   ```

4. **Update State**
   ```typescript
   setSelectedDateAttendances(json.data || []);
   ```

### Performance Optimization

**Before (Slow):**

- Made N sequential API calls (one per user)
- If 50 users: 50 API calls = ~5-10 seconds
- Network overhead: 50 HTTP requests

**After (Fast):**

- Single API call fetches all users
- If 50 users: 1 API call = ~200-500ms
- Network overhead: 1 HTTP request
- **10-20x faster!**

---

## Real-Time Updates (SSE)

### SSE Stream Endpoint

**GET `/api/attendance/stream`**

**Query Parameters:**

- `month`: `YYYY-MM` format (e.g., "2025-12")
- `userId`: Optional user ID filter

**How It Works:**

1. Client connects to SSE endpoint
2. Server sends initial attendance data
3. Server subscribes to Redis pub/sub channels:
   - `attendance:YYYY-MM` (month-specific)
   - `attendance:user:userId` (user-specific)
4. When attendance is created/updated, Redis publishes event
5. SSE stream sends update to all connected clients
6. Frontend updates UI in real-time

**Event Format:**

```json
{
  "type": "update",
  "attendance": {
    "id": "clx123...",
    "userId": "user123",
    "date": "2025-12-03T00:00:00Z",
    "status": "PRESENT",
    ...
  }
}
```

---

## Data Flow Diagram

```
┌─────────────┐
│   Calendar  │
│   (Click)   │
└──────┬──────┘
       │
       ▼
┌─────────────────┐
│ setSelectedDate │
└──────┬──────────┘
       │
       ▼
┌──────────────────────┐
│ useEffect triggers   │
│ fetchDateAttendance  │
└──────┬───────────────┘
       │
       ▼
┌─────────────────────────────┐
│ Single API Call             │
│ GET /api/attendance         │
│ ?allUsers=true              │
│ &startDate=...              │
│ &endDate=...                │
└──────┬──────────────────────┘
       │
       ▼
┌─────────────────────────────┐
│ Prisma Query                │
│ findMany({                  │
│   where: { date: {...} },   │
│   include: { user, ... }    │
│ })                          │
└──────┬──────────────────────┘
       │
       ▼
┌─────────────────────────────┐
│ Returns all users'          │
│ attendance for date         │
└──────┬──────────────────────┘
       │
       ▼
┌─────────────────────────────┐
│ setSelectedDateAttendances  │
│ (Updates UI)                │
└─────────────────────────────┘
```

---

## Permanent Attendance Storage

### How Attendance is Stored

1. **Database Persistence**

   - All attendance records are stored in PostgreSQL
   - Records are permanent and never automatically deleted
   - Only deleted when:
     - User is deleted (cascade delete)
     - Manual deletion via API (if implemented)

2. **Data Integrity**

   - Unique constraint `[userId, date]` prevents duplicates
   - Foreign key constraints ensure data consistency
   - Timestamps (`createdAt`, `updatedAt`) track record history

3. **Query Performance**
   - Index on `[userId, date]` for fast user-specific queries
   - Index on `[date]` for fast date-range queries
   - Optimized for common query patterns

### Attendance Lifecycle

```
1. User marks attendance
   ↓
2. POST /api/attendance
   ↓
3. Check if record exists (userId + date)
   ↓
4a. If exists: UPDATE record
4b. If not exists: CREATE record
   ↓
5. Save to database (permanent)
   ↓
6. Publish SSE event
   ↓
7. All connected clients receive update
   ↓
8. UI updates in real-time
```

---

## Best Practices

### 1. Date Handling

- Always use `startOfDay()` and `endOfDay()` for date comparisons
- Store dates normalized to start of day in database
- Use ISO 8601 format for API communication

### 2. Performance

- Use `allUsers=true` parameter for batch queries
- Avoid making N API calls in loops
- Leverage database indexes for fast queries

### 3. Real-Time Updates

- Use SSE for live updates across multiple clients
- Implement interaction tracking to prevent UI glitches
- Queue updates during user interactions

### 4. Error Handling

- Always check `json.success` before using data
- Handle network errors gracefully
- Show loading states during data fetching

---

## Testing Checklist

- [ ] Select date on calendar → Attendance records load quickly (< 500ms)
- [ ] Mark attendance for user → Updates appear immediately
- [ ] Multiple users mark attendance → No conflicts or data loss
- [ ] SSE updates work correctly → Real-time updates across clients
- [ ] Date selection disabled for future dates
- [ ] Attendance records persist after page refresh
- [ ] Search functionality works correctly
- [ ] Status badges display correctly

---

## Future Improvements

1. **Caching**: Add Redis cache for frequently accessed dates
2. **Pagination**: For very large user bases
3. **Bulk Operations**: Mark attendance for multiple users at once
4. **Export**: CSV/Excel export for attendance reports
5. **Analytics**: Attendance trends and statistics
6. **Notifications**: Alerts for missing attendance records

---

## Related Documentation

- [SSE Concurrent User Safety](./SSE_CONCURRENT_USER_SAFETY.md)
- [Changelog v2.12](../changelog/v2.12.md)
