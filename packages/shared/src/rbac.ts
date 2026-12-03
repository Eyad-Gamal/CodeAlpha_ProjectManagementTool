export const PROJECT_ROLES = ['owner', 'admin', 'member', 'viewer'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const PROJECT_VISIBILITIES = ['private', 'public_readonly'] as const;
export type ProjectVisibility = (typeof PROJECT_VISIBILITIES)[number];

export const PROJECT_STATUSES = ['active', 'archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export type Permission =
  | 'project:read'
  | 'project:update'
  | 'project:delete'
  | 'member:invite'
  | 'member:update_role'
  | 'member:remove'
  | 'list:create'
  | 'list:update'
  | 'list:delete'
  | 'task:create'
  | 'task:update'
  | 'task:move'
  | 'task:delete'
  | 'task:assign'
  | 'comment:create'
  | 'attachment:upload'
  | 'attachment:download';

const ROLE_PERMISSIONS: Record<ProjectRole, ReadonlySet<Permission>> = {
  owner: new Set<Permission>([
    'project:read',
    'project:update',
    'project:delete',
    'member:invite',
    'member:update_role',
    'member:remove',
    'list:create',
    'list:update',
    'list:delete',
    'task:create',
    'task:update',
    'task:move',
    'task:delete',
    'task:assign',
    'comment:create',
    'attachment:upload',
    'attachment:download',
  ]),
  admin: new Set<Permission>([
    'project:read',
    'project:update',
    'member:invite',
    'member:update_role',
    'member:remove',
    'list:create',
    'list:update',
    'list:delete',
    'task:create',
    'task:update',
    'task:move',
    'task:delete',
    'task:assign',
    'comment:create',
    'attachment:upload',
    'attachment:download',
  ]),
  member: new Set<Permission>([
    'project:read',
    'list:create',
    'list:update',
    'task:create',
    'task:update',
    'task:move',
    'task:delete',
    'task:assign',
    'comment:create',
    'attachment:upload',
    'attachment:download',
  ]),
  viewer: new Set<Permission>([
    'project:read',
    'attachment:download',
  ]),
};

export function hasPermission(role: ProjectRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

/**
 * Prevents BFLA / Privilege Escalation:
 * - Nobody can assign the 'owner' role via member management.
 * - Admins cannot modify or remove an owner or another admin.
 * - Only owners can promote/demote admins.
 */
export function canManageTargetMember(
  actorRole: ProjectRole,
  targetCurrentRole: ProjectRole,
  targetNewRole?: Exclude<ProjectRole, 'owner'>
): boolean {
  if (targetCurrentRole === 'owner') {
    return false;
  }
  if (actorRole === 'owner') {
    return true;
  }
  if (actorRole === 'admin') {
    if (targetCurrentRole === 'admin') return false;
    if (targetNewRole === 'admin') return false;
    return true;
  }
  return false;
}
