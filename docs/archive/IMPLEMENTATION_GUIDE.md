# 🐐 GOAT ERP - Complete Implementation Guide

**For Developers Understanding the Codebase**

This document explains the baseline principles, architecture patterns, and implementation details for every screen and function in the GOAT ERP application.

---

## Table of Contents

1. [Baseline Principles](#baseline-principles)
2. [Architecture Patterns](#architecture-patterns)
3. [Core Concepts](#core-concepts)
4. [Screen-by-Screen Implementation](#screen-by-screen-implementation)
5. [API Route Patterns](#api-route-patterns)
6. [State Management Patterns](#state-management-patterns)
7. [Real-Time Updates (SSE)](#real-time-updates-sse)

---

## Baseline Principles

### 1. **Next.js App Router Architecture**

The application uses **Next.js 15.5.4 with App Router**, which means:

- **File-based routing**: Each `page.tsx` in `src/app/` becomes a route
- **Server Components by default**: Components are server-rendered unless marked with `"use client"`
- **API Routes**: `src/app/api/` contains all API endpoints
- **Layouts**: `layout.tsx` files wrap pages with shared UI
- **Loading states**: `loading.tsx` files show loading UI

**Key Pattern:**
```typescript
// Server Component (default)
export default function Page() {
  // Can directly access database, no client-side code
}

// Client Component (interactive)
"use client";
export default function Page() {
  // Uses React hooks, state, event handlers
}
```

### 2. **Layered Architecture**

The application follows a **3-layer architecture**:

```
┌─────────────────────────────────┐
│  Presentation Layer (React)     │  ← Pages, Components, UI
├─────────────────────────────────┤
│  API Layer (Next.js Routes)     │  ← Route handlers, validation
├─────────────────────────────────┤
│  Service Layer (lib/db/services)│  ← Business logic, data access
├─────────────────────────────────┤
│  Data Layer (Prisma ORM)        │  ← Database queries
└─────────────────────────────────┘
```

**Why this matters:**
- **Separation of concerns**: Each layer has a specific responsibility
- **Reusability**: Service functions can be used across multiple API routes
- **Testability**: Each layer can be tested independently
- **Maintainability**: Changes in one layer don't affect others

### 3. **Service Layer Pattern**

All database operations go through service functions in `src/lib/db/services.ts`:

```typescript
// ❌ BAD: Direct Prisma in API route
export async function GET() {
  const users = await prisma.user.findMany(); // Don't do this
}

// ✅ GOOD: Use service layer
export async function GET() {
  const users = await userService.findAll(); // Use service
}
```

**Benefits:**
- Centralized data access logic
- Reusable across multiple API routes
- Easier to test and maintain
- Consistent error handling

### 4. **Role-Based Access Control (RBAC)**

Every route and API endpoint checks user permissions:

**Middleware Level** (`middleware.ts`):
- Checks if user is authenticated
- Checks if user role can access the route
- Redirects unauthorized users

**API Route Level**:
```typescript
const session = await auth();
if (!session?.user?.id) {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

const userRole = session.user.role;
if (!["DIRECTOR", "PROJECT_MANAGER"].includes(userRole)) {
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}
```

**Frontend Level**:
```typescript
const userRole = session?.user?.role;
const canCreate = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);
```

### 5. **Authentication Flow**

**How it works:**

1. **User logs in** → `POST /api/auth/[...nextauth]`
2. **NextAuth validates credentials** → Checks database, verifies password
3. **JWT token created** → Contains user ID, role, email
4. **Token stored in cookie** → HttpOnly, secure cookie
5. **Middleware checks token** → On every request
6. **Session available in components** → Via `useSession()` hook

**Key Files:**
- `src/lib/auth/config.ts` - NextAuth configuration
- `middleware.ts` - Route protection
- `src/app/auth/login/page.tsx` - Login UI

### 6. **Data Fetching Patterns**

**Client-Side Fetching:**
```typescript
useEffect(() => {
  const fetchData = async () => {
    const response = await fetch("/api/resource");
    const data = await response.json();
    setData(data.data);
  };
  fetchData();
}, []);
```

**Server-Side Fetching:**
```typescript
// In API route
export async function GET() {
  const data = await service.findAll();
  return NextResponse.json({ success: true, data });
}
```

**Real-Time Updates:**
- **SSE (Server-Sent Events)**: For real-time data streams
- **Polling**: Fallback when SSE unavailable or user is interacting
- **Hybrid Approach**: Switch between SSE and polling based on user interaction

### 7. **State Management**

**No global state management library** (no Redux, Zustand, etc.)

**Patterns used:**
- **React Hooks**: `useState`, `useEffect`, `useMemo`, `useCallback`
- **Context API**: For shared state (e.g., `TeamContext`)
- **Local State**: Component-level state for UI
- **Refs**: For values that don't trigger re-renders (`useRef`)

**Why this works:**
- Simpler mental model
- Less boilerplate
- Better performance (no unnecessary re-renders)
- Easier to debug

### 8. **Error Handling**

**API Routes:**
```typescript
try {
  const data = await service.findAll();
  return NextResponse.json({ success: true, data });
} catch (error) {
  console.error("Error:", error);
  return NextResponse.json(
    { success: false, error: "Internal server error" },
    { status: 500 }
  );
}
```

**Frontend:**
```typescript
try {
  const response = await fetch("/api/resource");
  const data = await response.json();
  if (data.success) {
    setData(data.data);
  } else {
    toast.error(data.error || "Failed to load data");
  }
} catch (error) {
  console.error("Error:", error);
  toast.error("Something went wrong");
}
```

### 9. **Loading States**

**Pattern:**
1. Set `loading = true` when fetch starts
2. Show skeleton/loading UI
3. Fetch data
4. Set `loading = false` when done
5. Show actual content

```typescript
const [loading, setLoading] = useState(true);

useEffect(() => {
  const fetchData = async () => {
    setLoading(true);
    try {
      const data = await fetch("/api/resource");
      setData(data);
    } finally {
      setLoading(false);
    }
  };
  fetchData();
}, []);
```

### 10. **Form Handling**

**Pattern:**
- **React Hook Form**: For form state management
- **Zod**: For validation schemas
- **shadcn/ui Form components**: For UI

```typescript
const form = useForm({
  resolver: zodResolver(createClientSchema),
  defaultValues: { name: "", email: "" },
});

const onSubmit = async (data) => {
  const response = await fetch("/api/clients", {
    method: "POST",
    body: JSON.stringify(data),
  });
};
```

---

## Architecture Patterns

### 1. **Component Structure**

```
src/components/
├── layout/          # Layout components (sidebar, dashboard layout)
├── dashboard/       # Dashboard-specific components
├── attendance/      # Attendance-specific components
├── teams/          # Team-specific components
├── clients/         # Client-specific components
├── calendar/        # Calendar components
├── ui/              # Reusable UI components (shadcn/ui)
└── auth/            # Authentication components
```

**Naming Convention:**
- **Pages**: `page.tsx` (Next.js convention)
- **Components**: `kebab-case.tsx` (e.g., `attendance-calendar-card.tsx`)
- **API Routes**: `route.ts` (Next.js convention)

### 2. **API Route Structure**

```
src/app/api/
├── resource/           # GET /api/resource, POST /api/resource
│   └── route.ts
├── resource/[id]/     # GET /api/resource/:id, PUT /api/resource/:id
│   └── route.ts
└── resource/stream/    # SSE endpoint
    └── route.ts
```

**Standard Pattern:**
```typescript
// GET /api/resource
export async function GET(request: NextRequest) {
  const session = await auth();
  // 1. Check authentication
  // 2. Check permissions
  // 3. Get query params
  // 4. Call service
  // 5. Return response
}

// POST /api/resource
export async function POST(request: NextRequest) {
  const session = await auth();
  // 1. Check authentication
  // 2. Check permissions
  // 3. Validate body
  // 4. Call service
  // 5. Log activity
  // 6. Publish SSE event
  // 7. Return response
}
```

### 3. **Database Schema Pattern**

**Prisma Schema:**
```prisma
model User {
  id        String   @id @default(cuid())
  email     String   @unique
  name      String?
  role      UserRole
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  
  // Relations
  teamMemberships TeamMembership[]
}
```

**Key Concepts:**
- **@id**: Primary key
- **@unique**: Unique constraint
- **@default(now())**: Auto-set timestamp
- **@updatedAt**: Auto-update timestamp
- **Relations**: Foreign key relationships

### 4. **Service Layer Pattern**

```typescript
export const userService = {
  async findAll() {
    return await prisma.user.findMany({
      where: { isActive: true },
      include: { teamMemberships: true },
    });
  },
  
  async findById(id: string) {
    return await prisma.user.findUnique({
      where: { id },
      include: { teamMemberships: true },
    });
  },
  
  async create(data: CreateUserData) {
    return await prisma.user.create({ data });
  },
};
```

**Benefits:**
- Reusable across API routes
- Consistent query patterns
- Easy to test
- Centralized business logic

---

## Core Concepts

### 1. **Session Management**

**How sessions work:**
- NextAuth creates JWT tokens
- Tokens stored in HttpOnly cookies
- Middleware validates tokens on every request
- `useSession()` hook provides session in components

**Accessing session:**
```typescript
// In API route
const session = await auth();
const userId = session?.user?.id;
const userRole = session?.user?.role;

// In client component
const { data: session } = useSession();
const userId = session?.user?.id;
const userRole = session?.user?.role;
```

### 2. **Permission Checking**

**Three levels of permission checks:**

1. **Middleware** (`middleware.ts`):
   - Route-level access control
   - Redirects unauthorized users

2. **API Route**:
   - Operation-level permissions
   - Returns 403 Forbidden if unauthorized

3. **Frontend**:
   - UI-level permissions
   - Hides/shows buttons based on role

### 3. **Activity Logging**

**Every important action is logged:**
```typescript
await createActivityLog({
  userId: session.user.id,
  action: "created",
  entityType: "client",
  entityId: client.id,
  description: `Created client "${client.name}"`,
  metadata: { clientId: client.id, name: client.name },
  teamId: client.teamId,
});
```

**Benefits:**
- Audit trail
- Activity feed
- Debugging
- Compliance

### 4. **Real-Time Updates (SSE)**

**How SSE works:**
1. Client opens EventSource connection
2. Server sends initial data
3. Server publishes events to Redis
4. SSE stream broadcasts events to all connected clients
5. Client receives updates and updates UI

**Pattern:**
```typescript
// Client
const eventSource = new EventSource("/api/resource/stream");
eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.type === "update") {
    setData(data.data);
  }
};

// Server
const stream = new ReadableStream({
  async start(controller) {
    // Send initial data
    controller.enqueue(`data: ${JSON.stringify({ type: "initial", data })}\n\n`);
    
    // Subscribe to Redis
    const unsubscribe = await subscribe(["resource:updated"], (channel, message) => {
      controller.enqueue(`data: ${JSON.stringify({ type: "update", data: JSON.parse(message) })}\n\n`);
    });
  },
});
```

### 5. **Caching Strategy**

**Redis caching for:**
- Dashboard stats
- Client lists
- Team lists
- Calendar shoots

**Pattern:**
```typescript
// Check cache first
const cached = await getCachedData(key);
if (cached) return cached;

// Fetch from database
const data = await service.findAll();

// Cache the result
await cacheData(key, data);

// Invalidate on updates
await invalidateCache(key);
```

### 6. **Error Boundaries**

**Pattern:**
- Try-catch in API routes
- Error handling in useEffect
- Toast notifications for user-facing errors
- Console logging for debugging

### 7. **Loading States**

**Three types of loading:**
1. **Initial load**: Full page skeleton
2. **Navigation**: Page transition skeleton
3. **Data refresh**: Inline loading spinner

**Pattern:**
```typescript
const [loading, setLoading] = useState(true);

useEffect(() => {
  setLoading(true);
  fetchData().finally(() => setLoading(false));
}, []);
```

---

## Screen-by-Screen Implementation

### 1. **Authentication Screens**

#### Login Page (`src/app/auth/login/page.tsx`)

**Implementation:**
- Client component (`"use client"`)
- Uses `signIn()` from NextAuth
- Form validation with React Hook Form
- Redirects to dashboard after login
- Shows error messages

**Key Concepts:**
- NextAuth `signIn()` function
- Form handling with React Hook Form
- Error state management
- Redirect after successful login

**Flow:**
1. User enters email/password
2. Form validates input
3. Calls `signIn("credentials", { email, password })`
4. NextAuth validates in `src/lib/auth/config.ts`
5. On success: Redirects to dashboard
6. On error: Shows error message

#### Register Page (`src/app/auth/register/page.tsx`)

**Implementation:**
- Client component
- Form with role selection
- Password hashing on server
- Creates user via API route

**Flow:**
1. User fills registration form
2. Form validates input
3. POST to `/api/auth/register`
4. API route hashes password and creates user
5. Redirects to login

---

### 2. **Dashboard Screen**

#### Main Dashboard (`src/app/dashboard/page.tsx`)

**Implementation:**
- Client component
- Fetches stats and shoots on mount
- Uses SSE for real-time client updates
- Role-specific rendering

**Data Fetching:**
```typescript
useEffect(() => {
  const loadDashboard = async () => {
    // Parallel fetching
    const [statsResponse, shootsResponse] = await Promise.all([
      fetch("/api/dashboard/stats"),
      fetch("/api/shoots"),
    ]);
    // Process responses
  };
  loadDashboard();
}, [session]);
```

**SSE Connection:**
```typescript
useEffect(() => {
  const eventSource = new EventSource("/api/clients/stream");
  eventSource.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === "update") {
      fetchClients(); // Refresh client list
    }
  };
  return () => eventSource.close();
}, []);
```

**Key Components:**
- `DashboardLayout`: Wraps page with sidebar
- `TeamDashboard`: Team-specific dashboard
- Stat cards: KPI displays
- Client inventory: List of clients
- Upcoming shoots: Calendar preview

**Role-Based Rendering:**
- **Director/Project Manager**: Full dashboard with stats
- **Team Manager/Member**: Team dashboard
- **Client**: Coming soon overlay

---

### 3. **Attendance Screen**

#### Attendance Page (`src/app/attendance/page.tsx`)

**Implementation:**
- Complex client component with multiple tabs
- Fetches attendance data based on role
- Uses SSE for real-time updates
- Multiple dialogs and drawers

**Data Fetching Pattern:**
```typescript
// Fetch today's attendance
useEffect(() => {
  const fetchTodayAttendance = async () => {
    const today = new Date();
    const params = new URLSearchParams({
      startDate: startOfDay(today).toISOString(),
      endDate: endOfDay(today).toISOString(),
    });
    
    if (isAdmin) {
      // Fetch all users' attendance
      params.append("allUsers", "true");
    } else {
      // Fetch only current user's attendance
      params.append("userId", userId);
    }
    
    const response = await fetch(`/api/attendance?${params.toString()}`);
    const data = await response.json();
    setTodayAttendances(data.data || []);
  };
  fetchTodayAttendance();
}, []);
```

**SSE Connection:**
```typescript
useEffect(() => {
  if (isUserInteracting) {
    // Use polling when user is interacting (safer)
    const pollInterval = setInterval(() => {
      fetchAttendance();
    }, 5000);
    return () => clearInterval(pollInterval);
  } else {
    // Use SSE when user is not interacting (more efficient)
    const eventSource = new EventSource("/api/attendance/stream");
    eventSource.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === "update") {
        fetchAttendance();
      }
    };
    return () => eventSource.close();
  }
}, [isUserInteracting]);
```

**Tabs:**
1. **Overview Tab** (Admins):
   - Monthly statistics
   - Calendar view
   - Loss of Pay requests
   - Attendance records table

2. **Records Tab**:
   - Attendance history table
   - Filterable by date range, user, status

3. **My Attendance Tab** (Team Members):
   - Side-by-side layout
   - Calendar (1/4 width)
   - Records table (3/4 width)

**Key Features:**
- **Mark Attendance Dialog**: Mark attendance for a date
- **Leave Request Dialog**: Submit leave requests
- **User Attendance Drawer**: View user's full attendance history
- **Calendar View**: Color-coded dates showing attendance status

**Color Coding:**
- Green: Present
- Red: Absent
- Yellow: Leave (Loss of Pay)
- Purple: Work From Home

---

### 4. **Teams Screen**

#### Teams List (`src/app/teams/page.tsx`)

**Implementation:**
- Client component
- Fetches teams on mount
- Search and filter functionality
- Grid/list view toggle

**Data Fetching:**
```typescript
useEffect(() => {
  const fetchTeams = async () => {
    const response = await fetch("/api/teams");
    const data = await response.json();
    if (data.success) {
      setTeams(data.data);
    }
  };
  fetchTeams();
}, []);
```

**Key Features:**
- Create team dialog
- Edit team dialog
- Team cards with member count
- Drag-and-drop reordering
- Team search

#### Team Detail Page (`src/app/teams/[id]/page.tsx`)

**Implementation:**
- Dynamic route with team ID
- Fetches team data on mount
- Multiple tabs for different views

**Tabs:**
1. **Overview**: Team stats, members, clients
2. **Pipeline**: Team's task pipeline
3. **Logs**: Team activity logs

**Data Fetching:**
```typescript
const fetchTeam = useCallback(async () => {
  const response = await fetch(`/api/teams/${params.id}`);
  const data = await response.json();
  if (data.success) {
    setTeam(data.data);
  }
}, [params.id]);

useEffect(() => {
  if (session?.user?.id) {
    fetchTeam();
  }
}, [session, fetchTeam]);
```

**Key Components:**
- `TeamMembersList`: Shows team members
- `ClientInlinePanel`: Inline client management
- `ShootPipelineCards`: Shoot pipeline view
- `TeamLogsSection`: Activity logs

---

### 5. **Clients Screen**

#### Clients List (`src/app/clients/page.tsx`)

**Implementation:**
- Client component
- Fetches clients on mount
- Search and filter
- Client-side navigation to detail page

**Navigation Pattern:**
```typescript
// Use Next.js Link for client-side navigation
import Link from "next/link";

<Link href={`/clients/${client.id}`}>
  <ClientCard client={client} />
</Link>
```

**Why Link instead of router.push:**
- Prevents sidebar refresh
- Faster navigation
- Better UX

#### Client Detail Page (`src/app/clients/[id]/page.tsx`)

**Implementation:**
- Dynamic route with client ID
- Fetches client data on mount
- Shoot-centric organization
- Multiple tabs

**Key Pattern:**
```typescript
// Always render DashboardLayout to prevent sidebar refresh
export default function ClientDetailsPage({ params }) {
  return (
    <DashboardLayout>
      {loading ? (
        <ClientDetailSkeleton />
      ) : (
        <ClientContent client={client} />
      )}
    </DashboardLayout>
  );
}
```

**Tabs:**
1. **Shoot Timeline**: Primary navigation - all shoots
2. **Projects**: Projects per shoot
3. **Video Library**: Videos per shoot
4. **Assets**: Assets per shoot
5. **Mother Doc Kanban**: 8-stage workflow per shoot

**Shoot-Centric Architecture:**
- All work organized by shoot dates
- Each shoot has its own projects, videos, assets
- Mother doc Kanban tracks shoot stages

---

### 6. **Calendar Screen**

#### Calendar Page (`src/app/calendar/page.tsx`)

**Implementation:**
- Client component
- Fetches shoots for current month
- Hybrid SSE/polling approach
- Month navigation

**Hybrid Approach:**
```typescript
// When user is interacting (dialog open), use polling
if (isUserInteracting) {
  const pollInterval = setInterval(() => {
    fetchShoots();
  }, 5000);
  return () => clearInterval(pollInterval);
}

// When user is NOT interacting, use SSE
const eventSource = new EventSource("/api/shoots/stream");
eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.type === "update") {
    fetchShoots();
  }
};
```

**Why Hybrid:**
- **SSE**: More efficient, real-time updates
- **Polling**: Safer when user is actively editing (prevents form resets)

**Key Features:**
- Monthly calendar view
- Color-coded by team
- Click date to see shoots
- Book shoot dialog
- Postpone shoot functionality

**Components:**
- `CalendarView`: Main calendar component
- `DayShootSheet`: Bottom sheet showing shoots for a date
- `BookShootDialog`: Dialog to create new shoot

---

### 7. **Pipeline Screen**

#### Pipeline Page (`src/app/pipeline/page.tsx`)

**Implementation:**
- Client component
- Kanban board with 4 columns
- Drag-and-drop task management
- SSE for real-time updates

**Kanban Implementation:**
```typescript
// Using @dnd-kit for drag and drop
import { DndContext, DragEndEvent } from "@dnd-kit/core";

const handleDragEnd = (event: DragEndEvent) => {
  const { active, over } = event;
  if (!over) return;
  
  const taskId = active.id as string;
  const newStatus = over.id as TaskStatus;
  
  // Update task status
  fetch(`/api/tasks/${taskId}`, {
    method: "PATCH",
    body: JSON.stringify({ status: newStatus }),
  });
};
```

**Columns:**
- To Do
- In Progress
- Completed
- Cancelled

**Features:**
- Create task dialog
- Edit task
- Assign to user
- Set priority
- Add comments
- Filter and search

---

### 8. **Logs Screen**

#### Activity Logs Page (`src/app/logs/page.tsx`)

**Implementation:**
- Client component
- Fetches logs with pagination
- SSE for real-time updates
- Filters by team, user, date, entity type

**Pagination:**
```typescript
const fetchLogs = async (page: number = 1) => {
  const limit = 100;
  const offset = (page - 1) * limit;
  
  const params = new URLSearchParams({
    limit: limit.toString(),
    offset: offset.toString(),
  });
  
  if (selectedTeam) params.append("teamId", selectedTeam);
  if (selectedUser) params.append("staffUserId", selectedUser);
  
  const response = await fetch(`/api/activity-logs?${params.toString()}`);
  const data = await response.json();
  setLogs(data.data);
  setPagination(data.pagination);
};
```

**SSE Connection:**
```typescript
useEffect(() => {
  const eventSource = new EventSource("/api/activity-logs/stream");
  eventSource.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === "new") {
      // Add new log to the top of the list
      setLogs((prev) => [data.log, ...prev]);
    }
  };
  return () => eventSource.close();
}, []);
```

**Filters:**
- Team filter
- User filter
- Date range filter
- Entity type filter

---

### 9. **Staff Screen**

#### Staff Page (`src/app/staff/page.tsx`)

**Implementation:**
- Client component
- Lists all staff members
- Create account functionality
- Role management

**Features:**
- Add team member dialog
- Create account for user
- Deactivate/reactivate users
- Reset passwords
- Assign to teams

---

### 10. **Settings Screen**

#### Settings Page (`src/app/settings/page.tsx`)

**Implementation:**
- Client component
- Sidebar customization
- User preferences

**Features:**
- Drag-and-drop sidebar items
- Hide/show sidebar items
- Save preferences to database

---

## API Route Patterns

### Standard GET Route

```typescript
export async function GET(request: NextRequest) {
  try {
    // 1. Authenticate
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    
    // 2. Check permissions
    const userRole = session.user.role;
    if (!["DIRECTOR", "PROJECT_MANAGER"].includes(userRole)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    
    // 3. Get query params
    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId");
    
    // 4. Check cache
    const cached = await getCachedData(teamId);
    if (cached) {
      return NextResponse.json({ success: true, data: cached, cached: true });
    }
    
    // 5. Fetch from database
    const data = await service.findAll(teamId);
    
    // 6. Cache result
    await cacheData(teamId, data);
    
    // 7. Return response
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
```

### Standard POST Route

```typescript
export async function POST(request: NextRequest) {
  try {
    // 1. Authenticate
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    
    // 2. Check permissions
    const userRole = session.user.role;
    if (!["DIRECTOR", "PROJECT_MANAGER"].includes(userRole)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    
    // 3. Parse and validate body
    const body = await request.json();
    const validatedData = createSchema.parse(body);
    
    // 4. Create resource
    const resource = await service.create({
      ...validatedData,
      createdById: session.user.id,
    });
    
    // 5. Log activity
    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "resource",
      entityId: resource.id,
      description: `Created resource "${resource.name}"`,
      metadata: { resourceId: resource.id },
    });
    
    // 6. Publish SSE event
    await publish("resource:created", {
      type: "created",
      resource: resource,
    });
    
    // 7. Invalidate cache
    await invalidateCache();
    
    // 8. Return response
    return NextResponse.json({ success: true, data: resource }, { status: 201 });
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
```

### SSE Stream Route

```typescript
export async function GET(request: NextRequest) {
  try {
    // 1. Authenticate
    const session = await auth();
    if (!session?.user?.id) {
      return new Response("Unauthorized", { status: 401 });
    }
    
    // 2. Get query params
    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId");
    
    // 3. Create SSE stream
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        
        // 4. Send initial data
        const initialData = await service.findAll(teamId);
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "initial", data: initialData })}\n\n`)
        );
        
        // 5. Subscribe to Redis channels
        const channels = ["resource:created", "resource:updated"];
        const unsubscribe = await subscribe(channels, (channel, message) => {
          try {
            const update = JSON.parse(message);
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: "update", ...update })}\n\n`)
            );
          } catch (error) {
            console.error("Error processing SSE message:", error);
          }
        });
        
        // 6. Keep connection alive
        const keepAlive = setInterval(() => {
          controller.enqueue(encoder.encode(`: keepalive\n\n`));
        }, 30000);
        
        // 7. Cleanup on abort
        request.signal.addEventListener("abort", () => {
          clearInterval(keepAlive);
          unsubscribe();
          controller.close();
        });
      },
    });
    
    // 8. Return stream
    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error("SSE stream error:", error);
    return new Response("Internal server error", { status: 500 });
  }
}
```

---

## State Management Patterns

### 1. **Local State with useState**

```typescript
const [data, setData] = useState([]);
const [loading, setLoading] = useState(true);
const [error, setError] = useState(null);
```

### 2. **Derived State with useMemo**

```typescript
const filteredData = useMemo(() => {
  return data.filter(item => item.status === "active");
}, [data]);
```

### 3. **Stable Functions with useCallback**

```typescript
const fetchData = useCallback(async () => {
  const response = await fetch("/api/data");
  const data = await response.json();
  setData(data.data);
}, []); // Empty deps = function never changes
```

### 4. **Refs for Non-Reactive Values**

```typescript
const isUserInteractingRef = useRef(false);

// Update ref without triggering re-render
isUserInteractingRef.current = true;
```

### 5. **Context for Shared State**

```typescript
// Create context
const TeamContext = createContext();

// Provide context
<TeamContext.Provider value={{ teams, setTeams }}>
  {children}
</TeamContext.Provider>

// Use context
const { teams } = useContext(TeamContext);
```

---

## Real-Time Updates (SSE)

### How SSE Works

1. **Client opens connection:**
```typescript
const eventSource = new EventSource("/api/resource/stream");
```

2. **Server sends initial data:**
```typescript
controller.enqueue(`data: ${JSON.stringify({ type: "initial", data })}\n\n`);
```

3. **Server subscribes to Redis:**
```typescript
await subscribe(["resource:updated"], (channel, message) => {
  controller.enqueue(`data: ${JSON.stringify({ type: "update", data: JSON.parse(message) })}\n\n`);
});
```

4. **Client receives updates:**
```typescript
eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.type === "update") {
    setData(data.data);
  }
};
```

### Hybrid SSE/Polling Pattern

**When to use polling:**
- User is actively interacting (dialog open, form editing)
- Prevents form resets from SSE updates
- Safer for concurrent user scenarios

**When to use SSE:**
- User is not interacting
- More efficient (no constant polling)
- Real-time updates

**Implementation:**
```typescript
const [isUserInteracting, setIsUserInteracting] = useState(false);

useEffect(() => {
  if (isUserInteracting) {
    // Use polling
    const pollInterval = setInterval(() => {
      fetchData();
    }, 5000);
    return () => clearInterval(pollInterval);
  } else {
    // Use SSE
    const eventSource = new EventSource("/api/resource/stream");
    return () => eventSource.close();
  }
}, [isUserInteracting]);
```

---

## Key Takeaways

1. **Always use service layer** for database operations
2. **Check permissions** at API route level
3. **Use SSE for real-time updates** when user is not interacting
4. **Use polling** when user is actively interacting
5. **Log all important actions** for audit trail
6. **Cache frequently accessed data** to improve performance
7. **Handle errors gracefully** with try-catch and user-friendly messages
8. **Use loading states** for better UX
9. **Follow Next.js App Router patterns** for routing and layouts
10. **Keep components focused** - one responsibility per component

---

**This guide covers the fundamental principles and implementation patterns used throughout the GOAT ERP application. Use it as a reference when working on new features or debugging existing code.**

