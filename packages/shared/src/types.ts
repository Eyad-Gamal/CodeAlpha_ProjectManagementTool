import type {
  ProjectRole,
  ProjectStatus,
  ProjectVisibility,
  TaskPriority,
} from './rbac';

export interface UserSummaryDTO {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  jobTitle: string | null;
}

export interface ProjectMemberDTO {
  id: string;
  userId: string;
  role: ProjectRole;
  joinedAt: string;
  user: UserSummaryDTO;
}

export interface ProjectAnalyticsDTO {
  totalTasks: number;
  doneTasks: number;
  completionPercentage: number;
  byPriority: Record<TaskPriority, number>;
}

export interface TaskCardDTO {
  id: string;
  projectId: string;
  listId: string;
  title: string;
  priority: TaskPriority;
  positionRank: string;
  version: number;
  dueDate: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  assignees: UserSummaryDTO[];
  commentsCount: number;
  attachmentsCount: number;
}

export interface TaskDetailDTO extends TaskCardDTO {
  description: string;
  attachments: TaskAttachmentDTO[];
}

export interface TaskAttachmentDTO {
  id: string;
  taskId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: UserSummaryDTO;
  createdAt: string;
}

export interface TaskCommentDTO {
  id: string;
  taskId: string;
  commentBody: string;
  createdAt: string;
  updatedAt: string;
  user: UserSummaryDTO;
}

export interface ActivityLogDTO {
  id: string;
  projectId: string;
  taskId: string | null;
  actionType: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor: UserSummaryDTO;
}

export interface NotificationDTO {
  id: string;
  projectId: string | null;
  type: string;
  payload: Record<string, unknown>;
  isRead: boolean;
  createdAt: string;
}

export interface BoardListDTO {
  id: string;
  projectId: string;
  title: string;
  positionRank: string;
  isDoneColumn: boolean;
  tasks: TaskCardDTO[];
}

export interface ProjectSummaryDTO {
  id: string;
  slug: string;
  name: string;
  description: string;
  themeColor: string;
  visibility: ProjectVisibility;
  status: ProjectStatus;
  myRole: ProjectRole;
  memberCount: number;
  analytics: ProjectAnalyticsDTO;
  createdAt: string;
}

export interface BoardResponseDTO {
  project: {
    id: string;
    slug: string;
    name: string;
    description: string;
    themeColor: string;
    visibility: ProjectVisibility;
    status: ProjectStatus;
    ownerId: string;
    myRole: ProjectRole;
    createdAt: string;
  };
  members: ProjectMemberDTO[];
  lists: BoardListDTO[];
  analytics: ProjectAnalyticsDTO;
}

export interface ApiSuccessResponse<T> {
  data: T;
  meta?: {
    requestId?: string;
    nextCursor?: string | null;
  };
}

export interface ProblemDetailsError {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  requestId?: string;
  errors?: Array<{ path: string; message: string }>;
}
