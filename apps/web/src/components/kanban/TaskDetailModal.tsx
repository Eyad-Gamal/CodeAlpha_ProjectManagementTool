'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
  Paperclip,
  Download,
  Trash2,
  Users,
  Activity,
  MessageSquare,
  Save,
} from 'lucide-react';
import type {
  ActivityLogDTO,
  ProjectMemberDTO,
  TaskCommentDTO,
  TaskDetailDTO,
  TaskPriority,
} from '@pmt/shared';
import { apiRequest, ApiClientError, downloadAttachmentBlob } from '@/lib/api';
import { getSocket } from '@/lib/socket';

function formatActivityMessage(a: ActivityLogDTO): string {
  const m = a.metadata ?? {};
  switch (a.actionType) {
    case 'task_created':
      return m.listTitle ? `created this task in "${String(m.listTitle)}"` : 'created this task';
    case 'task_moved':
      return `moved this task from "${String(m.fromListTitle ?? 'list')}" to "${String(
        m.toListTitle ?? 'list'
      )}"`;
    case 'task_reordered':
      return `reordered this task in "${String(m.toListTitle ?? 'list')}"`;
    case 'task_updated': {
      const fields = Array.isArray(m.fields) ? m.fields.join(', ') : 'details';
      return `updated ${fields}`;
    }
    case 'assignee_added':
      return `assigned ${String(m.assigneeName ?? 'a teammate')}`;
    case 'assignee_removed':
      return `unassigned ${String(m.assigneeName ?? 'a teammate')}`;
    case 'comment_added':
      return 'posted a comment';
    case 'attachment_uploaded':
      return `attached "${String(m.fileName ?? 'a file')}"`;
    default:
      return a.actionType.replace(/_/g, ' ');
  }
}

interface TaskDetailModalProps {
  projectId: string;
  taskId: string;
  members: ProjectMemberDTO[];
  canEdit: boolean;
  onClose: () => void;
  onTaskChanged: () => void;
}

export function TaskDetailModal({
  projectId,
  taskId,
  members,
  canEdit,
  onClose,
  onTaskChanged,
}: TaskDetailModalProps) {
  const [task, setTask] = useState<TaskDetailDTO | null>(null);
  const [comments, setComments] = useState<TaskCommentDTO[]>([]);
  const [nextCommentsCursor, setNextCommentsCursor] = useState<string | null>(null);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);
  const [activities, setActivities] = useState<ActivityLogDTO[]>([]);
  const [activeTab, setActiveTab] = useState<'comments' | 'activity'>('comments');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);

  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [uploading, setUploading] = useState(false);

  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [detailRes, commentsRes, actRes] = await Promise.all([
        apiRequest<TaskDetailDTO>(`/api/v1/projects/${projectId}/tasks/${taskId}`),
        apiRequest<TaskCommentDTO[]>(
          `/api/v1/projects/${projectId}/tasks/${taskId}/comments?limit=20`
        ),
        apiRequest<ActivityLogDTO[]>(
          `/api/v1/projects/${projectId}/activities?taskId=${taskId}&limit=30`
        ),
      ]);
      const d = detailRes.data;
      setTask(d);
      setTitle(d.title);
      setDescription(d.description);
      setPriority(d.priority);
      setDueDate(d.dueDate ? d.dueDate.slice(0, 10) : '');
      setComments(commentsRes.data);
      setNextCommentsCursor(commentsRes.meta?.nextCursor ?? null);
      setActivities(actRes.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load task details');
    } finally {
      setLoading(false);
    }
  }, [projectId, taskId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Escape-to-close, initial focus, and Real-Time comments inside the open modal
  useEffect(() => {
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);

    const socket = getSocket();
    const handleLiveComment = (incoming: TaskCommentDTO) => {
      if (incoming.taskId !== taskId) return;
      setComments((prev) =>
        prev.some((c) => c.id === incoming.id) ? prev : [incoming, ...prev]
      );
    };
    socket?.on('comment_added', handleLiveComment);

    return () => {
      window.removeEventListener('keydown', onKey);
      socket?.off('comment_added', handleLiveComment);
    };
  }, [onClose, taskId]);

  async function handleSaveDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!task) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<TaskDetailDTO>(`/api/v1/projects/${projectId}/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title,
          description,
          priority,
          dueDate: dueDate ? new Date(`${dueDate}T12:00:00.000Z`).toISOString() : null,
          version: task.version,
        }),
      });
      setTask(res.data);
      setSavedNotice('Saved');
      setTimeout(() => setSavedNotice(''), 2000);
      onTaskChanged();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not update task');
      if (err instanceof ApiClientError && err.status === 409) {
        await loadAll();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleAssignee(userId: string) {
    if (!task || !canEdit) return;
    const isAssigned = task.assignees.some((a) => a.id === userId);
    try {
      await apiRequest(`/api/v1/projects/${projectId}/tasks/${taskId}/assignees`, {
        method: 'POST',
        body: JSON.stringify({ userId, action: isAssigned ? 'unassign' : 'assign' }),
      });
      await loadAll();
      onTaskChanged();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update assignee');
    }
  }

  async function handlePostComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    setPostingComment(true);
    setError(null);
    try {
      const res = await apiRequest<TaskCommentDTO>(
        `/api/v1/projects/${projectId}/tasks/${taskId}/comments`,
        {
          method: 'POST',
          body: JSON.stringify({ commentBody: commentText.trim() }),
        }
      );
      setComments((prev) =>
        prev.some((c) => c.id === res.data.id) ? prev : [res.data, ...prev]
      );
      setCommentText('');
      onTaskChanged();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to post comment');
    } finally {
      setPostingComment(false);
    }
  }

  async function handleLoadOlderComments() {
    if (!nextCommentsCursor || loadingMoreComments) return;
    setLoadingMoreComments(true);
    try {
      const res = await apiRequest<TaskCommentDTO[]>(
        `/api/v1/projects/${projectId}/tasks/${taskId}/comments?limit=20&cursor=${encodeURIComponent(
          nextCommentsCursor
        )}`
      );
      setComments((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...res.data.filter((c) => !seen.has(c.id))];
      });
      setNextCommentsCursor(res.meta?.nextCursor ?? null);
    } finally {
      setLoadingMoreComments(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await apiRequest(`/api/v1/projects/${projectId}/tasks/${taskId}/attachments`, {
        method: 'POST',
        body: formData,
      });
      await loadAll();
      onTaskChanged();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Attachment upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleDelete() {
    if (!confirm('Permanently delete this task?')) return;
    await apiRequest(`/api/v1/projects/${projectId}/tasks/${taskId}`, { method: 'DELETE' });
    onTaskChanged();
    onClose();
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
        aria-labelledby="task-modal-heading"
        className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-h-[90vh] sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Card Details {task ? `• v${task.version}` : ''}
            </p>
            <h2
              id="task-modal-heading"
              className="truncate text-base font-bold text-slate-900 sm:text-lg dark:text-white"
            >
              {task?.title ?? 'Loading...'}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {canEdit && task && (
              <button
                type="button"
                onClick={handleDelete}
                aria-label="Delete task"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                title="Delete Task"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close task modal"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {error && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          {loading || !task ? (
            <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading task details...
            </p>
          ) : (
            <div className="grid gap-6 md:grid-cols-3">
              {/* Main Edit Form + Comments/Activity */}
              <div className="space-y-6 md:col-span-2">
                <form onSubmit={handleSaveDetails} className="space-y-4">
                  <div>
                    <label
                      htmlFor="tm-title-input"
                      className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-400"
                    >
                      Title
                    </label>
                    <input
                      id="tm-title-input"
                      type="text"
                      disabled={!canEdit}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="tm-desc-input"
                      className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-400"
                    >
                      Description
                    </label>
                    <textarea
                      id="tm-desc-input"
                      rows={4}
                      disabled={!canEdit}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Add detailed specifications or acceptance criteria..."
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="tm-priority-input"
                        className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-400"
                      >
                        Priority
                      </label>
                      <select
                        id="tm-priority-input"
                        disabled={!canEdit}
                        value={priority}
                        onChange={(e) => setPriority(e.target.value as TaskPriority)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="critical">Critical</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="tm-due-input"
                        className="block text-xs font-semibold uppercase text-slate-600 dark:text-slate-400"
                      >
                        Due Date
                      </label>
                      <input
                        id="tm-due-input"
                        type="date"
                        disabled={!canEdit}
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        {saving ? 'Saving...' : 'Save Changes'}
                      </button>
                      {savedNotice && (
                        <span
                          role="status"
                          className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                        >
                          {savedNotice}
                        </span>
                      )}
                    </div>
                  )}
                </form>

                {/* Comments / Activity Tabs */}
                <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
                  <div className="mb-4 flex gap-2" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'comments'}
                      onClick={() => setActiveTab('comments')}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        activeTab === 'comments'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" /> Comments (
                      {comments.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'activity'}
                      onClick={() => setActiveTab('activity')}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        activeTab === 'activity'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <Activity className="h-3.5 w-3.5" aria-hidden="true" /> Activity (
                      {activities.length})
                    </button>
                  </div>

                  {activeTab === 'comments' ? (
                    <div className="space-y-4">
                      {canEdit && (
                        <form onSubmit={handlePostComment} className="flex gap-2">
                          <label htmlFor="tm-comment-input" className="sr-only">
                            Write a comment
                          </label>
                          <input
                            id="tm-comment-input"
                            type="text"
                            value={commentText}
                            onChange={(e) => setCommentText(e.target.value)}
                            placeholder="Write a comment for the team..."
                            className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                          />
                          <button
                            type="submit"
                            disabled={postingComment || !commentText.trim()}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" /> Send
                          </button>
                        </form>
                      )}

                      <ul className="space-y-2.5">
                        {comments.length === 0 ? (
                          <li className="text-xs text-slate-500">
                            No comments yet. Start the discussion!
                          </li>
                        ) : (
                          comments.map((c) => (
                            <li
                              key={c.id}
                              className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/70"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                                  {c.user.name}
                                </span>
                                <span className="text-slate-500">
                                  {new Date(c.createdAt).toLocaleString()}
                                </span>
                              </div>
                              <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-800 dark:text-slate-200">
                                {c.commentBody}
                              </p>
                            </li>
                          ))
                        )}
                      </ul>

                      {nextCommentsCursor && (
                        <button
                          type="button"
                          disabled={loadingMoreComments}
                          onClick={handleLoadOlderComments}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          {loadingMoreComments ? 'Loading...' : 'Load older comments'}
                        </button>
                      )}
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {activities.length === 0 ? (
                        <li className="text-xs text-slate-500">No activity recorded yet.</li>
                      ) : (
                        activities.map((a) => (
                          <li
                            key={a.id}
                            className="rounded-lg border border-slate-200/80 bg-slate-50 p-2.5 text-xs dark:border-slate-800/80 dark:bg-slate-950/50"
                          >
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {a.actor.name}
                            </span>{' '}
                            <span className="text-slate-700 dark:text-slate-300">
                              {formatActivityMessage(a)}
                            </span>
                            <span className="ml-2 text-slate-500">
                              &middot; {new Date(a.createdAt).toLocaleString()}
                            </span>
                          </li>
                        ))
                      )}
                    </ul>
                  )}
                </div>
              </div>

              {/* Right Sidebar: Assignees & Attachments */}
              <aside className="space-y-5">
                <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" /> Assignees
                  </h3>
                  <div className="mt-3 space-y-2">
                    {members.map((m) => {
                      const assigned = task.assignees.some((a) => a.id === m.userId);
                      return (
                        <button
                          key={m.userId}
                          type="button"
                          disabled={!canEdit}
                          onClick={() => void handleToggleAssignee(m.userId)}
                          className={`flex min-h-[36px] w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                            assigned
                              ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-900 dark:border-indigo-500/60 dark:bg-indigo-500/15 dark:text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-slate-700'
                          }`}
                        >
                          <span className="truncate">{m.user.name}</span>
                          <span className="text-[10px] font-bold uppercase">
                            {assigned ? 'Assigned' : '+ Add'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      <Paperclip className="h-3.5 w-3.5" aria-hidden="true" /> Attachments
                    </h3>
                    {canEdit && (
                      <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-300 dark:hover:bg-slate-700">
                        {uploading ? 'Uploading...' : '+ Add file'}
                        <input
                          type="file"
                          className="sr-only"
                          accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.md"
                          onChange={handleFileUpload}
                        />
                      </label>
                    )}
                  </div>
                  <div className="mt-3 space-y-2">
                    {task.attachments.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        PNG, JPG, WebP, PDF, or TXT up to 5 MB.
                      </p>
                    ) : (
                      task.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 text-xs dark:border-slate-800 dark:bg-slate-900"
                        >
                          <div className="min-w-0">
                            <p
                              className="truncate font-medium text-slate-800 dark:text-slate-200"
                              title={att.originalName}
                            >
                              {att.originalName}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {Math.max(1, Math.round(att.sizeBytes / 1024))} KB
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Download ${att.originalName}`}
                            onClick={() =>
                              void downloadAttachmentBlob(projectId, att.id, att.originalName)
                            }
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-slate-800"
                            title="Download securely"
                          >
                            <Download className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </aside>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
