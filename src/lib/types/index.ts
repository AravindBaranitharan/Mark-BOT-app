import {
  UserRole,
  TaskStatus,
  PipelineStage,
  InvoiceStatus,
  NotificationType,
} from "@prisma/client";

// Re-export Prisma enums for convenience
export { NotificationType } from "@prisma/client";

// User Types
export interface User {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  avatar: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// Team Types
export interface Team {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  members: TeamMembership[];
  clients: Client[];
}

export interface TeamMembership {
  id: string;
  userId: string;
  teamId: string;
  role: string;
  user: User;
  team: Team;
}

// Client Types
export interface Client {
  id: string;
  name: string;
  email: string;
  company: string | null;
  phone: string | null;
  address: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  teamId: string;
  team: Team;
  projects: Project[];
  accounts: ClientAccount[];
}

export interface ClientAccount {
  id: string;
  email: string;
  password: string;
  clientId: string;
  userId: string | null;
  client: Client;
  user: User | null;
}

// Project Types
export interface Project {
  id: string;
  name: string;
  description: string | null;
  status: string;
  startDate: Date | null;
  endDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  clientId: string;
  client: Client;
  tasks: Task[];
  assets: Asset[];
}

// Task Types
export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  dueDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  projectId: string;
  project: Project;
  assigneeId: string | null;
  assignee: User | null;
  creatorId: string;
  creator: User;
  comments: Comment[];
}

// Pipeline Types
export interface Pipeline {
  id: string;
  name: string;
  stages: string[];
  clientId: string;
  createdAt: Date;
  updatedAt: Date;
  client: Client;
  items: PipelineItem[];
}

export interface PipelineItem {
  id: string;
  title: string;
  stage: PipelineStage;
  dueDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  pipelineId: string;
  pipeline: Pipeline;
  tasks: Task[];
}

// Asset Types
export interface Asset {
  id: string;
  name: string;
  description: string | null;
  filePath: string;
  fileSize: number;
  mimeType: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  projectId: string;
  project: Project;
}

// Invoice Types
export interface Invoice {
  id: string;
  number: string;
  amount: number;
  status: InvoiceStatus;
  dueDate: Date;
  paidDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  clientId: string;
  client: Client;
  creatorId: string;
  creator: User;
}

// Comment Types
export interface Comment {
  id: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  taskId: string;
  task: Task;
  userId: string;
  user: User;
}

// Notification Types
export interface Notification {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  createdAt: Date;
  userId: string;
  user: User;
}

// Calendar Types
export interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  startDate: Date;
  endDate: Date;
  type: string;
  createdAt: Date;
  updatedAt: Date;
}

// Dashboard Types
export interface DashboardStats {
  totalClients: number;
  monthlyRevenue: number;
  activeProjects: number;
  pendingTasks: number;
  overdueInvoices: number;
}

// API Response Types
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

// Form Types
export interface LoginForm {
  email: string;
  password: string;
}

export interface RegisterForm {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface CreateTeamForm {
  name: string;
  description?: string;
}

export interface CreateClientForm {
  name: string;
  email: string;
  company?: string;
  phone?: string;
  address?: string;
  teamId: string;
}

export interface CreateTaskForm {
  title: string;
  description?: string;
  dueDate?: Date;
  projectId: string;
  assigneeId?: string;
}

export interface CreateProjectForm {
  name: string;
  description?: string;
  startDate?: Date;
  endDate?: Date;
  clientId: string;
}
