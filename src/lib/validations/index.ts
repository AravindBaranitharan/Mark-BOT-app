import { z } from "zod";
import {
  UserRole,
  TaskStatus,
  PipelineStage,
  InvoiceStatus,
} from "@prisma/client";
import {
  MIN_MONTHLY_VIDEO_TARGET,
  MAX_MONTHLY_VIDEO_TARGET,
} from "@/lib/clients/monthly-target";

// Re-export Prisma enums
export { UserRole, TaskStatus, PipelineStage, InvoiceStatus };

// Auth Schemas
export const loginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const registerSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  role: z.nativeEnum(UserRole),
});

export const resetPasswordSchema = z.object({
  email: z.string().email("Invalid email address"),
});

// Team Schemas
export const createTeamSchema = z.object({
  name: z.string().min(2, "Team name must be at least 2 characters"),
  description: z.string().optional(),
  teamTypeId: z.string().min(1, "Team type is required"),
  showInSidebar: z.boolean().optional().default(false),
  // Optional: a PROJECT_MANAGER or TEAM_MANAGER who leads the team
  leadId: z.string().optional(),
});

export const updateTeamSchema = z.object({
  name: z.string().min(2, "Team name must be at least 2 characters").optional(),
  description: z.string().optional(),
  teamTypeId: z.string().min(1, "Team type is required").optional(),
  showInSidebar: z.boolean().optional(),
});

export const editTeamSchema = z.object({
  name: z.string().min(2, "Team name must be at least 2 characters"),
  description: z.string().optional(),
  teamTypeId: z.string().min(1, "Team type is required"),
  showInSidebar: z.boolean().optional().default(false),
});

export const addTeamMemberSchema = z.object({
  userId: z.string().min(1, "User ID is required"),
  role: z.enum(["manager", "member"]),
});

// Job role within a team: preset or custom text; empty means "not set"
export const teamRoleTitleSchema = z
  .string()
  .trim()
  .max(50, "Team role must be 50 characters or fewer");

// Adding an existing user to a team by email (Add Member dialog)
export const addTeamMemberByEmailSchema = z.object({
  email: z.string().email("Invalid email address"),
  role: z.enum(["manager", "member"]),
  title: teamRoleTitleSchema.optional(),
});

export const addMemberSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Invalid email address"),
  role: z.string().min(1, "Role is required"),
  position: z.string().optional(),
  phone: z.string().optional(),
  hireDate: z.date().optional(),
  salary: z.string().optional(),
  skills: z.array(z.string()).optional(),
  teamId: z.string().optional(),
});

export const updateMemberSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").optional(),
  email: z.string().email("Invalid email address").optional(),
  role: z.string().optional(),
  position: z.string().optional(),
  phone: z.string().optional(),
  hireDate: z.date().optional(),
  salary: z.string().optional(),
  skills: z.array(z.string()).optional(),
  teamId: z.string().optional(),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(["manager", "member"]),
});

// Client Schemas
const pointOfContactSchema = z.object({
  name: z.string().min(1, "POC name is required"),
  email: z.string().email("Invalid email address").optional().nullable(),
  phone: z.string().optional().nullable(),
  designation: z.string().optional().nullable(),
});

// Videos delivered per month for a client. Whole number, 1-100.
export const monthlyVideoTargetSchema = z
  .number({ error: "Videos per month must be a number" })
  .int("Videos per month must be a whole number")
  .min(MIN_MONTHLY_VIDEO_TARGET, "Videos per month must be at least 1")
  .max(MAX_MONTHLY_VIDEO_TARGET, "Videos per month cannot exceed 100");

export const createClientSchema = z.object({
  name: z.string().min(2, "Client name must be at least 2 characters"),
  email: z.string().email("Invalid email address"),
  company: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  niche: z.string().min(1, "Niche is required"),
  teamId: z.string().optional().nullable(),
  pointsOfContact: z
    .array(pointOfContactSchema)
    .min(1, "At least one point of contact is required"),
  projectType: z.string().min(1, "Project type is required"),
  onboardingDate: z.string().min(1, "Onboarding date is required"),
  billingCycle: z.string().optional().nullable(),
  monthlyVideoTarget: monthlyVideoTargetSchema.optional(),
});

export const updateClientSchema = z.object({
  name: z
    .string()
    .min(2, "Client name must be at least 2 characters")
    .optional(),
  email: z.string().email("Invalid email address").optional(),
  company: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  niche: z.string().optional(),
  teamId: z
    .preprocess(
      (val) => (val === "" || val === undefined ? null : val),
      z.string().nullable().optional()
    ), // Transform empty strings to null before validation
  pointsOfContact: z.array(pointOfContactSchema).optional(),
  projectType: z.string().optional(),
  onboardingDate: z.string().optional(),
  billingCycle: z.string().nullable().optional(),
  monthlyVideoTarget: monthlyVideoTargetSchema.optional(),
});

// Project Schemas
export const createProjectSchema = z.object({
  name: z.string().min(2, "Project name must be at least 2 characters"),
  description: z.string().optional(),
  startDate: z.date().optional(),
  endDate: z.date().optional(),
  clientId: z.string().min(1, "Client ID is required"),
});

export const updateProjectSchema = z.object({
  name: z
    .string()
    .min(2, "Project name must be at least 2 characters")
    .optional(),
  description: z.string().optional(),
  startDate: z.date().optional(),
  endDate: z.date().optional(),
  status: z.string().optional(),
});

// Task Schemas
export const createTaskSchema = z.object({
  title: z.string().min(2, "Task title must be at least 2 characters"),
  description: z.string().optional(),
  dueDate: z.date().optional(),
  projectId: z.string().min(1, "Project ID is required"),
  assigneeId: z.string().optional(),
});

export const updateTaskSchema = z.object({
  title: z
    .string()
    .min(2, "Task title must be at least 2 characters")
    .optional(),
  description: z.string().optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  dueDate: z.date().optional(),
  assigneeId: z.string().optional(),
});

// Pipeline Schemas
export const createPipelineSchema = z.object({
  name: z.string().min(2, "Pipeline name must be at least 2 characters"),
  stages: z.array(z.string()).min(1, "At least one stage is required"),
  clientId: z.string().min(1, "Client ID is required"),
});

export const createPipelineItemSchema = z.object({
  title: z.string().min(2, "Item title must be at least 2 characters"),
  stage: z.nativeEnum(PipelineStage),
  dueDate: z.date().optional(),
  pipelineId: z.string().min(1, "Pipeline ID is required"),
});

export const updatePipelineItemSchema = z.object({
  title: z
    .string()
    .min(2, "Item title must be at least 2 characters")
    .optional(),
  stage: z.nativeEnum(PipelineStage).optional(),
  dueDate: z.date().optional(),
});

// Asset Schemas
export const createAssetSchema = z.object({
  name: z.string().min(2, "Asset name must be at least 2 characters"),
  description: z.string().optional(),
  projectId: z.string().min(1, "Project ID is required"),
});

export const updateAssetSchema = z.object({
  name: z
    .string()
    .min(2, "Asset name must be at least 2 characters")
    .optional(),
  description: z.string().optional(),
  status: z.enum(["draft", "approved", "final"]).optional(),
});

// Invoice Schemas
export const createInvoiceSchema = z.object({
  amount: z.number().positive("Amount must be positive"),
  dueDate: z.date(),
  clientId: z.string().min(1, "Client ID is required"),
});

export const updateInvoiceSchema = z.object({
  amount: z.number().positive("Amount must be positive").optional(),
  status: z.nativeEnum(InvoiceStatus).optional(),
  dueDate: z.date().optional(),
  paidDate: z.date().optional(),
});

// Comment Schemas
export const createCommentSchema = z.object({
  content: z.string().min(1, "Comment content is required"),
  taskId: z.string().min(1, "Task ID is required"),
});

// Calendar Schemas
export const createCalendarEventSchema = z.object({
  title: z.string().min(2, "Event title must be at least 2 characters"),
  description: z.string().optional(),
  startDate: z.date(),
  endDate: z.date(),
  type: z.enum(["shoot", "edit", "deadline", "meeting"]),
});

export const updateCalendarEventSchema = z.object({
  title: z
    .string()
    .min(2, "Event title must be at least 2 characters")
    .optional(),
  description: z.string().optional(),
  startDate: z.date().optional(),
  endDate: z.date().optional(),
  type: z.enum(["shoot", "edit", "deadline", "meeting"]).optional(),
});

// Search and Filter Schemas
export const searchSchema = z.object({
  query: z.string().optional(),
  page: z.number().int().positive().default(1),
  limit: z.number().int().positive().max(100).default(10),
});

export const taskFilterSchema = z.object({
  status: z.nativeEnum(TaskStatus).optional(),
  assigneeId: z.string().optional(),
  projectId: z.string().optional(),
  dueDateFrom: z.date().optional(),
  dueDateTo: z.date().optional(),
});

export const clientFilterSchema = z.object({
  teamId: z.string().optional(),
  isActive: z.boolean().optional(),
  search: z.string().optional(),
});

export const invoiceFilterSchema = z.object({
  status: z.nativeEnum(InvoiceStatus).optional(),
  clientId: z.string().optional(),
  dueDateFrom: z.date().optional(),
  dueDateTo: z.date().optional(),
});
