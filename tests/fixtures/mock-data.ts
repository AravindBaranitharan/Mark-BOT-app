/**
 * Wynza ERP - Shared Mock Data for Playwright Tests
 * All mock data used across frontend and API tests
 */

// ── Auth Credentials ──────────────────────────────────────────────────────────
export const MOCK_USERS = {
  director: {
    email: "admin@goaterp.com",
    password: "password123",
    name: "Admin Director",
    role: "DIRECTOR",
  },
  projectManager: {
    email: "manager@goaterp.com",
    password: "password123",
    name: "Project Manager",
    role: "PROJECT_MANAGER",
  },
  teamMember: {
    email: "member@goaterp.com",
    password: "password123",
    name: "Team Member",
    role: "TEAM_MEMBER",
  },
  invalid: {
    email: "invalid@goaterp.com",
    password: "wrongpassword",
  },
} as const;

// ── Mock Client Data ──────────────────────────────────────────────────────────
export const MOCK_CLIENT = {
  id: "mock-client-001",
  name: "Acme Corp",
  email: "contact@acmecorp.com",
  company: "Acme Corporation",
  phone: "+91 98765 43210",
  address: "123 Business Park, Mumbai, MH 400001",
  niche: "E-Commerce",
  isActive: true,
  teamId: null,
  createdAt: "2026-01-15T10:00:00.000Z",
  updatedAt: "2026-04-01T10:00:00.000Z",
  pointsOfContact: [
    {
      name: "John Doe",
      email: "john@acmecorp.com",
      phone: "+91 98765 00001",
      designation: "Marketing Head",
    },
  ],
};

export const MOCK_CLIENT_LIST = [
  MOCK_CLIENT,
  {
    id: "mock-client-002",
    name: "TechStart",
    email: "hello@techstart.io",
    company: "TechStart Solutions",
    phone: "+91 98765 43211",
    address: "456 Tech Hub, Bangalore, KA 560001",
    niche: "SaaS",
    isActive: true,
    teamId: "mock-team-001",
    createdAt: "2026-02-10T10:00:00.000Z",
    updatedAt: "2026-04-05T10:00:00.000Z",
    pointsOfContact: [],
  },
  {
    id: "mock-client-003",
    name: "RetailMax",
    email: "info@retailmax.com",
    company: "RetailMax Pvt Ltd",
    phone: "+91 98765 43212",
    address: "789 Commerce Street, Delhi, DL 110001",
    niche: "Retail",
    isActive: false,
    teamId: "mock-team-001",
    createdAt: "2026-03-01T10:00:00.000Z",
    updatedAt: "2026-04-10T10:00:00.000Z",
    pointsOfContact: [],
  },
];

// ── Mock Team Data ────────────────────────────────────────────────────────────
export const MOCK_TEAM = {
  id: "mock-team-001",
  name: "Content Team Alpha",
  description: "Primary content production team",
  createdAt: "2026-01-01T10:00:00.000Z",
  updatedAt: "2026-04-01T10:00:00.000Z",
  members: [
    {
      id: "mock-member-001",
      userId: "mock-user-003",
      teamId: "mock-team-001",
      role: "TEAM_MANAGER",
      user: {
        id: "mock-user-003",
        name: "Alice Manager",
        email: "alice@goaterp.com",
        role: "TEAM_MANAGER",
      },
    },
  ],
};

export const MOCK_TEAM_LIST = [
  MOCK_TEAM,
  {
    id: "mock-team-002",
    name: "Content Team Beta",
    description: "Secondary content production team",
    createdAt: "2026-02-01T10:00:00.000Z",
    updatedAt: "2026-04-05T10:00:00.000Z",
    members: [],
  },
];

// ── Mock Staff Data ───────────────────────────────────────────────────────────
export const MOCK_STAFF = {
  id: "mock-staff-001",
  name: "Bob Smith",
  email: "bob@goaterp.com",
  role: "TEAM_MEMBER",
  isActive: true,
  avatar: null,
  createdAt: "2026-01-20T10:00:00.000Z",
  updatedAt: "2026-04-01T10:00:00.000Z",
};

export const MOCK_STAFF_LIST = [
  MOCK_STAFF,
  {
    id: "mock-staff-002",
    name: "Carol Jones",
    email: "carol@goaterp.com",
    role: "TEAM_MANAGER",
    isActive: true,
    avatar: null,
    createdAt: "2026-01-25T10:00:00.000Z",
    updatedAt: "2026-04-02T10:00:00.000Z",
  },
  {
    id: "mock-staff-003",
    name: "Dave Wilson",
    email: "dave@goaterp.com",
    role: "TEAM_MEMBER",
    isActive: false,
    avatar: null,
    createdAt: "2026-02-01T10:00:00.000Z",
    updatedAt: "2026-04-10T10:00:00.000Z",
  },
];

// ── Mock Shoot Data ───────────────────────────────────────────────────────────
export const MOCK_SHOOT = {
  id: "mock-shoot-001",
  title: "Q2 Product Launch Video",
  description: "Annual product launch shoot for summer collection",
  clientId: "mock-client-001",
  teamId: "mock-team-001",
  shootDate: "2026-05-15T09:00:00.000Z",
  location: "Studio A, Mumbai",
  status: "SCHEDULED",
  createdAt: "2026-04-01T10:00:00.000Z",
  updatedAt: "2026-04-10T10:00:00.000Z",
};

// ── Mock Attendance Data ──────────────────────────────────────────────────────
export const MOCK_ATTENDANCE = {
  id: "mock-att-001",
  userId: "mock-user-003",
  date: "2026-04-16",
  status: "PRESENT",
  checkInTime: "2026-04-16T09:00:00.000Z",
  checkOutTime: "2026-04-16T18:00:00.000Z",
  notes: null,
};

// ── Mock Dashboard Stats ──────────────────────────────────────────────────────
export const MOCK_DASHBOARD_STATS = {
  totalClients: 45,
  activeClients: 38,
  totalTeams: 6,
  totalStaff: 28,
  shootsThisMonth: 12,
  pendingTasks: 23,
  presentToday: 22,
  absentToday: 3,
};

// ── Mock Notification Data ────────────────────────────────────────────────────
export const MOCK_NOTIFICATIONS = [
  {
    id: "mock-notif-001",
    type: "TASK_ASSIGNED",
    title: "New task assigned",
    message: "You have been assigned a new task: Edit Q2 Video",
    isRead: false,
    createdAt: "2026-04-16T08:00:00.000Z",
    userId: "mock-user-003",
  },
  {
    id: "mock-notif-002",
    type: "APPROVAL_REQUESTED",
    title: "Approval required",
    message: "Script for Acme Corp needs your approval",
    isRead: true,
    createdAt: "2026-04-15T14:00:00.000Z",
    userId: "mock-user-003",
  },
];

// ── Mock Task Data ────────────────────────────────────────────────────────────
export const MOCK_TASK = {
  id: "mock-task-001",
  title: "Edit Q2 Product Launch Video",
  description: "Color grading and sound mixing for the main product video",
  status: "IN_PROGRESS",
  assigneeId: "mock-user-003",
  clientId: "mock-client-001",
  teamId: "mock-team-001",
  dueDate: "2026-04-20T18:00:00.000Z",
  createdAt: "2026-04-10T10:00:00.000Z",
  updatedAt: "2026-04-15T10:00:00.000Z",
};

// ── New Client Form Data (for UI tests) ──────────────────────────────────────
export const NEW_CLIENT_FORM = {
  name: "Playwright Test Client",
  email: "playwright@testclient.com",
  company: "Playwright Testing Co",
  phone: "+91 99999 00001",
  address: "Test Address, Test City, TC 000001",
  niche: "Technology",
};

// ── New Staff Form Data (for UI tests) ───────────────────────────────────────
export const NEW_STAFF_FORM = {
  name: "Test Staff Member",
  email: "teststaff@goaterp.com",
  phone: "+91 99999 00002",
  role: "TEAM_MEMBER",
};
