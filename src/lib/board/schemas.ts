import { z } from "zod";
import { plainLength } from "@/lib/board/mentions";

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex value like #3B82F6");

const columnName = z
  .string()
  .trim()
  .min(1, "Column name is required")
  .max(40, "Column name must be 40 characters or fewer");

const priority = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

// Accepts an ISO date/datetime string, or null to clear
const dueDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid due date")
  .nullable();

export const createColumnSchema = z.object({
  name: columnName,
  color: hexColor.nullable().optional(),
  isDone: z.boolean().optional(),
});

export const updateColumnSchema = z
  .object({
    name: columnName.optional(),
    color: hexColor.nullable().optional(),
    isDone: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export const reorderColumnsSchema = z.object({
  columnIds: z.array(z.string().min(1)).min(1),
});

// Shoots a task is tagged with (checked against the client on the server)
const shootIds = z.array(z.string().min(1)).max(10, "Tag at most 10 shoots");

// Reels a task is tagged with (checked against the client on the server)
const reelIds = z.array(z.string().min(1)).max(10, "Tag at most 10 reels");

// Client topics a task is tagged with (checked against the client on the server)
const topicIds = z.array(z.string().min(1)).max(10, "Tag at most 10 topics");

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  shootIds: shootIds.optional(),
  reelIds: reelIds.optional(),
  topicIds: topicIds.optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  priority: priority.optional(),
  dueDate: dueDate.optional(),
  assigneeId: z.string().min(1).nullable().optional(),
  columnId: z.string().min(1).optional(),
});

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(200).optional(),
    shootIds: shootIds.optional(),
    reelIds: reelIds.optional(),
    topicIds: topicIds.optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    priority: priority.optional(),
    dueDate: dueDate.optional(),
    assigneeId: z.string().min(1).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

/** Visible characters allowed in a comment (mention tokens count as @Name) */
export const COMMENT_MAX_LENGTH = 2000;

export const commentBodySchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Comment can't be empty")
    // Raw cap leaves room for mention tokens (@[Name](id)) on top of the text
    .max(6000, "Comment is too long")
    .refine(
      (v) => plainLength(v) <= COMMENT_MAX_LENGTH,
      `Comment must be ${COMMENT_MAX_LENGTH} characters or fewer`,
    ),
});

export const moveTaskSchema = z.object({
  columnId: z.string().min(1),
  /** Zero-based slot inside the destination column */
  index: z.number().int().min(0),
});
