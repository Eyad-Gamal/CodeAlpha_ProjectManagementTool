'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, UserPlus, Trash2 } from 'lucide-react';
import { canManageTargetMember, type ProjectMemberDTO, type ProjectRole } from '@pmt/shared';
import { apiRequest, ApiClientError } from '@/lib/api';

interface MembersModalProps {
  projectId: string;
  myRole: ProjectRole;
  members: ProjectMemberDTO[];
  onClose: () => void;
  onUpdated: () => void;
}

export function MembersModal({
  projectId,
  myRole,
  members,
  onClose,
  onUpdated,
}: MembersModalProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'member' | 'viewer'>('member');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const canInvite = myRole === 'owner' || myRole === 'admin';

  useEffect(() => {
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiRequest(`/api/v1/projects/${projectId}/members`, {
        method: 'POST',
        body: JSON.stringify({ email, role }),
      });
      setEmail('');
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to add member');
    } finally {
      setBusy(false);
    }
  }

  async function handleRoleChange(userId: string, nextRole: 'admin' | 'member' | 'viewer') {
    setError(null);
    try {
      await apiRequest(`/api/v1/projects/${projectId}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update role');
    }
  }

  async function handleRemove(userId: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/projects/${projectId}/members/${userId}`, { method: 'DELETE' });
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to remove member');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="members-modal-title"
        className="w-full max-w-lg rounded-t-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <h2
            id="members-modal-title"
            className="text-lg font-bold text-slate-900 dark:text-white"
          >
            Team Members &amp; Roles
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close team modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
          >
            {error}
          </p>
        )}

        {canInvite && (
          <form onSubmit={handleInvite} className="mt-4 flex flex-wrap gap-2">
            <label htmlFor="invite-email" className="sr-only">
              Teammate email
            </label>
            <input
              id="invite-email"
              type="email"
              required
              placeholder="teammate@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <select
              aria-label="Member role"
              value={role}
              onChange={(e) => setRole(e.target.value as 'admin' | 'member' | 'viewer')}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              {myRole === 'owner' && <option value="admin">Admin</option>}
              <option value="member">Member</option>
              <option value="viewer">Viewer (Read-Only)</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> Invite
            </button>
          </form>
        )}

        <ul className="mt-5 max-h-72 space-y-2 overflow-y-auto">
          {members.map((m) => {
            const manageable = canManageTargetMember(myRole, m.role);
            return (
              <li
                key={m.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {m.user.name}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {m.user.email}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {manageable ? (
                    <>
                      <select
                        aria-label={`Change role for ${m.user.name}`}
                        value={m.role}
                        onChange={(e) =>
                          void handleRoleChange(
                            m.userId,
                            e.target.value as 'admin' | 'member' | 'viewer'
                          )
                        }
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        {myRole === 'owner' && <option value="admin">Admin</option>}
                        <option value="member">Member</option>
                        <option value="viewer">Viewer</option>
                      </select>
                      <button
                        type="button"
                        aria-label={`Remove ${m.user.name}`}
                        onClick={() => void handleRemove(m.userId)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                        title="Remove member"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold capitalize text-indigo-800 dark:bg-slate-800 dark:text-slate-300">
                      {m.role}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
