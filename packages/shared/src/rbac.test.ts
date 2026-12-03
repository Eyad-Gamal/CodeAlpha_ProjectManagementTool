import { describe, expect, it } from 'vitest';
import { canManageTargetMember, hasPermission } from './rbac';

describe('RBAC Permission Matrix', () => {
  it('grants viewer read-only permissions', () => {
    expect(hasPermission('viewer', 'project:read')).toBe(true);
    expect(hasPermission('viewer', 'attachment:download')).toBe(true);
    expect(hasPermission('viewer', 'task:move')).toBe(false);
    expect(hasPermission('viewer', 'task:create')).toBe(false);
    expect(hasPermission('viewer', 'comment:create')).toBe(false);
  });

  it('prevents non-owners from deleting projects', () => {
    expect(hasPermission('owner', 'project:delete')).toBe(true);
    expect(hasPermission('admin', 'project:delete')).toBe(false);
    expect(hasPermission('member', 'project:delete')).toBe(false);
  });

  it('blocks privilege escalation and owner removal', () => {
    expect(canManageTargetMember('admin', 'owner')).toBe(false);
    expect(canManageTargetMember('owner', 'owner')).toBe(false);
    expect(canManageTargetMember('admin', 'admin')).toBe(false);
    expect(canManageTargetMember('admin', 'member', 'admin')).toBe(false);
    expect(canManageTargetMember('admin', 'member', 'viewer')).toBe(true);
    expect(canManageTargetMember('owner', 'member', 'admin')).toBe(true);
    expect(canManageTargetMember('member', 'viewer')).toBe(false);
  });
});
