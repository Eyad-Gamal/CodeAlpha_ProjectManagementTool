import { z } from 'zod';
import {
  PROJECT_ROLES,
  PROJECT_STATUSES,
  PROJECT_VISIBILITIES,
  TASK_PRIORITIES,
} from './rbac';

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const uuidSchema = z.string().regex(uuidRegex, 'Invalid UUID format');

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code');

export const rankSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[0-9A-Za-z]+$/, 'Invalid rank string');

// ---------------- Auth Schemas ----------------
export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: z.string().trim().toLowerCase().email('Invalid email address').max(255),
    password: z
      .string()
      .min(10, 'Password must be at least 10 characters')
      .max(128)
      .regex(/[A-Z]/, 'Password must include an uppercase letter')
      .regex(/[a-z]/, 'Password must include a lowercase letter')
      .regex(/[0-9]/, 'Password must include a number')
      .regex(/[^A-Za-z0-9]/, 'Password must include a special character'),
    jobTitle: z.string().trim().max(100).optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(255),
    password: z.string().min(1).max(128),
  })
  .strict();

// ---------------- Project Schemas ----------------
export const createProjectSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(2000).optional().default(''),
    themeColor: hexColorSchema.optional().default('#6366f1'),
    visibility: z.enum(PROJECT_VISIBILITIES).optional().default('private'),
  })
  .strict();

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    themeColor: hexColorSchema.optional(),
    visibility: z.enum(PROJECT_VISIBILITIES).optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
  })
  .strict();

// ---------------- Member Schemas ----------------
export const addMemberSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(255),
    role: z.enum(['admin', 'member', 'viewer']).default('member'),
  })
  .strict();

export const updateMemberRoleSchema = z
  .object({
    role: z.enum(['admin', 'member', 'viewer']),
  })
  .strict();

// ---------------- Board List Schemas ----------------
export const createListSchema = z
  .object({
    title: z.string().trim().min(1).max(80),
    isDoneColumn: z.boolean().optional().default(false),
  })
  .strict();

export const updateListSchema = z
  .object({
    title: z.string().trim().min(1).max(80).optional(),
    isDoneColumn: z.boolean().optional(),
    prevRank: rankSchema.nullable().optional(),
    nextRank: rankSchema.nullable().optional(),
  })
  .strict();

// ---------------- Task Schemas ----------------
export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(10000).optional().default(''),
    priority: z.enum(TASK_PRIORITIES).optional().default('medium'),
    dueDate: z.string().datetime({ offset: true }).nullable().optional(),
    assigneeIds: z.array(uuidSchema).max(20).optional(),
  })
  .strict();

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(10000).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    dueDate: z.string().datetime({ offset: true }).nullable().optional(),
    version: z.number().int().positive(),
  })
  .strict();

export const moveTaskSchema = z
  .object({
    targetListId: uuidSchema,
    prevRank: rankSchema.nullable().optional(),
    nextRank: rankSchema.nullable().optional(),
    version: z.number().int().positive(),
  })
  .strict();

// ---------------- Assignee & Comment Schemas ----------------
export const toggleAssigneeSchema = z
  .object({
    userId: uuidSchema,
    action: z.enum(['assign', 'unassign']).default('assign'),
  })
  .strict();

export const createCommentSchema = z
  .object({
    commentBody: z.string().trim().min(1, 'Comment cannot be empty').max(4000),
  })
  .strict();

// ---------------- Query & Pagination Schemas ----------------
export const cursorPaginationSchema = z
  .object({
    cursor: uuidSchema.optional(),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  })
  .strict();

// ---------------- WebSocket Schemas ----------------
export const socketProjectRoomSchema = z
  .object({
    projectId: uuidSchema,
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type AddMemberInput = z.infer<typeof addMemberSchema>;
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
export type CreateListInput = z.infer<typeof createListSchema>;
export type UpdateListInput = z.infer<typeof updateListSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type MoveTaskInput = z.infer<typeof moveTaskSchema>;
export type ToggleAssigneeInput = z.infer<typeof toggleAssigneeSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export const ALL_PROJECT_ROLES = PROJECT_ROLES;
