'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import {
  ArrowLeft,
  Globe,
  Plus,
  Search,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  hasPermission,
  rankBetween,
  type BoardListDTO,
  type BoardResponseDTO,
  type ProjectAnalyticsDTO,
  type TaskCardDTO,
  type TaskPriority,
} from '@pmt/shared';
import { useAuth } from '@/components/auth/AuthContext';
import { apiRequest, ApiClientError } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { KanbanColumn } from '@/components/kanban/KanbanColumn';
import { TaskCard } from '@/components/kanban/TaskCard';
import { TaskDetailModal } from '@/components/kanban/TaskDetailModal';
import { MembersModal } from '@/components/kanban/MembersModal';

export default function ProjectKanbanPage() {
  const params = useParams<{ projectId: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const projectId = params.projectId;

  const [board, setBoard] = useState<BoardResponseDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>('all');
  const [onlyMine, setOnlyMine] = useState(false);

  const [activeTask, setActiveTask] = useState<TaskCardDTO | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [membersOpen, setMembersOpen] = useState(false);

  const [newListTitle, setNewListTitle] = useState('');
  const [addingList, setAddingList] = useState(false);

  // Prevents socket jitter & captures clean rollback snapshot during drag
  const draggingRef = useRef(false);
  const dragSnapshotRef = useRef<BoardResponseDTO | null>(null);
  const dragOriginVersionRef = useRef<number>(1);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const fetchBoard = useCallback(async () => {
    try {
      const res = await apiRequest<BoardResponseDTO>(`/api/v1/projects/${projectId}/board`);
      setBoard(res.data);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load project board');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void fetchBoard();
  }, [fetchBoard]);

  // Real-Time Socket.io Project Room Sync
  useEffect(() => {
    const socket = getSocket();
    if (!socket || !projectId) return;

    const joinRoom = () => {
      setSocketConnected(true);
      socket.emit('join_project_room', { projectId });
    };

    if (socket.connected) joinRoom();
    socket.on('connect', joinRoom);
    socket.on('disconnect', () => setSocketConnected(false));

    const handleTaskMoved = (delta: {
      taskId: string;
      fromListId: string;
      toListId: string;
      positionRank: string;
      version: number;
    }) => {
      if (draggingRef.current) return;
      setBoard((prev) => {
        if (!prev) return prev;
        let movedCard: TaskCardDTO | null = null;
        const strippedLists = prev.lists.map((l) => {
          const remaining = l.tasks.filter((t) => {
            if (t.id === delta.taskId) {
              movedCard = {
                ...t,
                listId: delta.toListId,
                positionRank: delta.positionRank,
                version: delta.version,
              };
              return false;
            }
            return true;
          });
          return { ...l, tasks: remaining };
        });

        if (!movedCard) return prev;
        const finalLists = strippedLists.map((l) => {
          if (l.id !== delta.toListId) return l;
          const nextTasks = [...l.tasks, movedCard!].sort((a, b) =>
            a.positionRank < b.positionRank ? -1 : a.positionRank > b.positionRank ? 1 : 0
          );
          return { ...l, tasks: nextTasks };
        });
        return { ...prev, lists: finalLists };
      });
    };

    const handleTaskCreated = (card: TaskCardDTO) => {
      setBoard((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          lists: prev.lists.map((l) => {
            if (l.id !== card.listId) return l;
            if (l.tasks.some((t) => t.id === card.id)) return l;
            return { ...l, tasks: [...l.tasks, card] };
          }),
        };
      });
    };

    const handleTaskDeleted = (payload: { taskId: string; listId: string }) => {
      setBoard((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          lists: prev.lists.map((l) => ({
            ...l,
            tasks: l.tasks.filter((t) => t.id !== payload.taskId),
          })),
        };
      });
    };

    const handleListCreated = (list: BoardListDTO) => {
      setBoard((prev) => {
        if (!prev) return prev;
        if (prev.lists.some((l) => l.id === list.id)) return prev;
        return { ...prev, lists: [...prev.lists, list] };
      });
    };

    const handleListDeleted = (payload: { listId: string }) => {
      setBoard((prev) => {
        if (!prev) return prev;
        return { ...prev, lists: prev.lists.filter((l) => l.id !== payload.listId) };
      });
    };

    const handleAnalyticsUpdated = (analytics: ProjectAnalyticsDTO) => {
      setBoard((prev) => (prev ? { ...prev, analytics } : prev));
    };

    const handleCommentAdded = (comment: { taskId: string }) => {
      setBoard((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          lists: prev.lists.map((l) => ({
            ...l,
            tasks: l.tasks.map((t) =>
              t.id === comment.taskId ? { ...t, commentsCount: t.commentsCount + 1 } : t
            ),
          })),
        };
      });
    };

    const handleRefresh = () => {
      if (!draggingRef.current) void fetchBoard();
    };

    const handleRevoked = (payload: { projectId: string }) => {
      if (payload.projectId === projectId) {
        router.replace('/app');
      }
    };

    socket.on('task_moved', handleTaskMoved);
    socket.on('task_created', handleTaskCreated);
    socket.on('task_deleted', handleTaskDeleted);
    socket.on('list_created', handleListCreated);
    socket.on('list_deleted', handleListDeleted);
    socket.on('analytics_updated', handleAnalyticsUpdated);
    socket.on('comment_added', handleCommentAdded);
    socket.on('task_updated', handleRefresh);
    socket.on('assignee_updated', handleRefresh);
    socket.on('membership_revoked', handleRevoked);

    return () => {
      socket.emit('leave_project_room', { projectId });
      socket.off('connect', joinRoom);
      socket.off('task_moved', handleTaskMoved);
      socket.off('task_created', handleTaskCreated);
      socket.off('task_deleted', handleTaskDeleted);
      socket.off('list_created', handleListCreated);
      socket.off('list_deleted', handleListDeleted);
      socket.off('analytics_updated', handleAnalyticsUpdated);
      socket.off('comment_added', handleCommentAdded);
      socket.off('task_updated', handleRefresh);
      socket.off('assignee_updated', handleRefresh);
      socket.off('membership_revoked', handleRevoked);
    };
  }, [projectId, router, fetchBoard]);

  const canEdit = board ? hasPermission(board.project.myRole, 'task:move') : false;
  const canDeleteList = board ? hasPermission(board.project.myRole, 'list:delete') : false;
  const isFiltering = Boolean(searchQuery.trim() || priorityFilter !== 'all' || onlyMine);
  const dragEnabled = canEdit && !isFiltering;

  const filteredLists = useMemo(() => {
    if (!board) return [];
    const q = searchQuery.trim().toLowerCase();
    return board.lists.map((l) => ({
      ...l,
      tasks: l.tasks.filter((t) => {
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        if (q && !t.title.toLowerCase().includes(q)) return false;
        if (onlyMine && user && !t.assignees.some((a) => a.id === user.id)) return false;
        return true;
      }),
    }));
  }, [board, searchQuery, priorityFilter, onlyMine, user]);

  function findTaskLocation(lists: BoardListDTO[], taskId: string) {
    for (let li = 0; li < lists.length; li++) {
      const ti = lists[li].tasks.findIndex((t) => t.id === taskId);
      if (ti !== -1) {
        return { listIdx: li, taskIdx: ti, task: lists[li].tasks[ti] };
      }
    }
    return null;
  }

  function handleDragStart(event: DragStartEvent) {
    if (!board || !dragEnabled) return;
    const loc = findTaskLocation(board.lists, String(event.active.id));
    if (!loc) return;
    draggingRef.current = true;
    dragSnapshotRef.current = board;
    dragOriginVersionRef.current = loc.task.version;
    setActiveTask(loc.task);
  }

  /**
   * Live cross-column visual preview while dragging over another column.
   */
  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over || !dragEnabled) return;
    const activeId = String(active.id);
    const overId = String(over.id);

    setBoard((prev) => {
      if (!prev) return prev;
      const from = findTaskLocation(prev.lists, activeId);
      if (!from) return prev;

      const targetListId = overId.startsWith('list:')
        ? overId.slice(5)
        : prev.lists.find((l) => l.tasks.some((t) => t.id === overId))?.id;
      if (!targetListId || targetListId === from.task.listId) return prev;

      const targetList = prev.lists.find((l) => l.id === targetListId);
      if (!targetList) return prev;

      const overIdx = overId.startsWith('list:')
        ? targetList.tasks.length
        : targetList.tasks.findIndex((t) => t.id === overId);
      const insertAt = overIdx < 0 ? targetList.tasks.length : overIdx;

      const moved: TaskCardDTO = { ...from.task, listId: targetListId };
      return {
        ...prev,
        lists: prev.lists.map((l) => {
          if (l.id === from.task.listId) {
            return { ...l, tasks: l.tasks.filter((t) => t.id !== activeId) };
          }
          if (l.id === targetListId) {
            const next = l.tasks.filter((t) => t.id !== activeId);
            next.splice(insertAt, 0, moved);
            return { ...l, tasks: next };
          }
          return l;
        }),
      };
    });
  }

  function handleDragCancel() {
    draggingRef.current = false;
    setActiveTask(null);
    if (dragSnapshotRef.current) {
      setBoard(dragSnapshotRef.current);
      dragSnapshotRef.current = null;
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    setActiveTask(null);
    const snapshot = dragSnapshotRef.current;
    dragSnapshotRef.current = null;

    if (!board || !dragEnabled || !event.over) {
      draggingRef.current = false;
      if (snapshot) setBoard(snapshot);
      return;
    }

    const activeId = String(event.active.id);
    const overId = String(event.over.id);

    const currentLoc = findTaskLocation(board.lists, activeId);
    if (!currentLoc) {
      draggingRef.current = false;
      return;
    }

    let targetListId = currentLoc.task.listId;
    let targetIndex = currentLoc.taskIdx;

    if (overId.startsWith('list:')) {
      targetListId = overId.slice(5);
      const tl = board.lists.find((l) => l.id === targetListId);
      targetIndex = tl ? tl.tasks.filter((t) => t.id !== activeId).length : 0;
    } else if (overId !== activeId) {
      const overLoc = findTaskLocation(board.lists, overId);
      if (overLoc) {
        targetListId = board.lists[overLoc.listIdx].id;
        targetIndex = overLoc.taskIdx;
      }
    }

    const targetList = board.lists.find((l) => l.id === targetListId);
    if (!targetList) {
      draggingRef.current = false;
      return;
    }

    const siblings = targetList.tasks.filter((t) => t.id !== activeId);
    const clampedIdx = Math.min(Math.max(0, targetIndex), siblings.length);
    const prevRank = clampedIdx > 0 ? siblings[clampedIdx - 1].positionRank : null;
    const nextRank = clampedIdx < siblings.length ? siblings[clampedIdx].positionRank : null;

    let optimisticRank: string;
    try {
      optimisticRank = rankBetween(prevRank, nextRank);
    } catch {
      draggingRef.current = false;
      await fetchBoard();
      return;
    }

    const originVersion = dragOriginVersionRef.current;
    const movedTask: TaskCardDTO = {
      ...currentLoc.task,
      listId: targetListId,
      positionRank: optimisticRank,
      version: originVersion + 1,
    };

    // Finalize 0ms optimistic placement
    setBoard((curr) => {
      if (!curr) return curr;
      return {
        ...curr,
        lists: curr.lists.map((l) => {
          const without = l.tasks.filter((t) => t.id !== activeId);
          if (l.id !== targetListId) return { ...l, tasks: without };
          const next = [...without];
          next.splice(clampedIdx, 0, movedTask);
          return { ...l, tasks: next };
        }),
      };
    });

    try {
      const res = await apiRequest<{
        positionRank: string;
        version: number;
        analytics: ProjectAnalyticsDTO;
      }>(`/api/v1/projects/${projectId}/tasks/${activeId}/move`, {
        method: 'PATCH',
        body: JSON.stringify({
          targetListId,
          prevRank,
          nextRank,
          version: originVersion,
        }),
      });

      setBoard((curr) =>
        curr
          ? {
              ...curr,
              analytics: res.data.analytics,
              lists: curr.lists.map((l) => ({
                ...l,
                tasks: l.tasks.map((t) =>
                  t.id === activeId
                    ? { ...t, positionRank: res.data.positionRank, version: res.data.version }
                    : t
                ),
              })),
            }
          : curr
      );
    } catch {
      if (snapshot) setBoard(snapshot);
      await fetchBoard();
    } finally {
      draggingRef.current = false;
    }
  }

  async function handleCreateTask(listId: string, title: string, priority: TaskPriority) {
    await apiRequest(`/api/v1/projects/${projectId}/lists/${listId}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title, priority }),
    });
    await fetchBoard();
  }

  async function handleCreateList(e: React.FormEvent) {
    e.preventDefault();
    if (!newListTitle.trim()) return;
    await apiRequest(`/api/v1/projects/${projectId}/lists`, {
      method: 'POST',
      body: JSON.stringify({ title: newListTitle.trim() }),
    });
    setNewListTitle('');
    setAddingList(false);
    await fetchBoard();
  }

  async function handleDeleteList(listId: string) {
    if (!confirm('Delete this column and all tasks inside it?')) return;
    await apiRequest(`/api/v1/projects/${projectId}/lists/${listId}`, { method: 'DELETE' });
    await fetchBoard();
  }

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-600 dark:text-slate-400">
        Loading real-time Kanban board...
      </div>
    );
  }

  if (error || !board) {
    return (
      <div className="mx-auto max-w-lg p-12 text-center">
        <p className="text-sm text-rose-700 dark:text-rose-300">{error ?? 'Project unavailable'}</p>
        <Link href="/app" className="mt-4 inline-block text-sm font-semibold text-indigo-600 dark:text-indigo-400">
          &larr; Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-57px)] flex-col">
      {/* Project Analytics & Mobile-First Filter Header */}
      <div className="border-b border-slate-200 bg-white/85 px-4 py-4 backdrop-blur-sm sm:px-6 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/app"
              aria-label="Back to projects"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-md"
                  style={{ backgroundColor: board.project.themeColor }}
                />
                <h1 className="text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                  {board.project.name}
                </h1>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-indigo-800 dark:bg-slate-800 dark:text-slate-300">
                  {board.project.myRole}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    socketConnected
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {socketConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                  {socketConnected ? 'Live' : 'Reconnecting'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                critical {board.analytics.byPriority.critical} &middot; high{' '}
                {board.analytics.byPriority.high} &middot; medium {board.analytics.byPriority.medium}{' '}
                &middot; low {board.analytics.byPriority.low}
              </p>
            </div>
          </div>

          {/* Live Progress Bar & Actions */}
          <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:w-auto sm:justify-end">
            <div
              className="flex min-w-[180px] flex-1 items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 sm:flex-none dark:border-slate-800 dark:bg-slate-950/70"
              aria-live="polite"
            >
              <div
                role="progressbar"
                aria-label="Project completion progress"
                aria-valuenow={board.analytics.completionPercentage}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 sm:w-28 dark:bg-slate-800"
              >
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300 dark:bg-emerald-500"
                  style={{ width: `${board.analytics.completionPercentage}%` }}
                />
              </div>
              <span className="whitespace-nowrap text-xs font-semibold text-slate-700 dark:text-slate-200">
                {board.analytics.completionPercentage}% ({board.analytics.doneTasks}/
                {board.analytics.totalTasks})
              </span>
            </div>

            <div className="flex items-center gap-2">
              {board.project.visibility === 'public_readonly' && (
                <Link
                  href={`/b/${board.project.slug}`}
                  target="_blank"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" /> Public
                </Link>
              )}

              <button
                type="button"
                onClick={() => setMembersOpen(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" /> Members ({board.members.length})
              </button>
            </div>
          </div>
        </div>

        {/* Mobile-Responsive Filter Bar with "Mine" Toggle */}
        <div className="mx-auto mt-3 flex max-w-[1600px] flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-56">
            <label htmlFor="board-search" className="sr-only">
              Search cards
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="board-search"
              type="search"
              placeholder="Search cards..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <label htmlFor="board-priority-filter" className="sr-only">
            Filter by priority
          </label>
          <select
            id="board-priority-filter"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'all')}
            className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-indigo-500 sm:w-44 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
          >
            <option value="all">All priorities</option>
            <option value="critical">Critical ({board.analytics.byPriority.critical})</option>
            <option value="high">High ({board.analytics.byPriority.high})</option>
            <option value="medium">Medium ({board.analytics.byPriority.medium})</option>
            <option value="low">Low ({board.analytics.byPriority.low})</option>
          </select>

          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 select-none hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
            <input
              type="checkbox"
              checked={onlyMine}
              onChange={(e) => setOnlyMine(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
            Mine
          </label>

          {isFiltering && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setPriorityFilter('all');
                setOnlyMine(false);
              }}
              className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Clear filters
            </button>
          )}
        </div>

        {isFiltering && (
          <p className="mx-auto mt-2 max-w-[1600px] text-xs text-amber-700 dark:text-amber-300">
            Drag-and-drop is paused while filters are active so hidden cards keep their exact order.
          </p>
        )}
      </div>

      {/* Horizontal Snap-Scroll Kanban Board */}
      <div className="kanban-scroll flex-1 overflow-x-auto px-4 py-5 sm:px-6 sm:py-6">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div className="mx-auto flex max-w-[1600px] snap-x snap-mandatory items-start gap-4 pb-4 sm:snap-none sm:gap-5">
            {filteredLists.map((list) => (
              <KanbanColumn
                key={list.id}
                list={list}
                canEdit={canEdit}
                dragEnabled={dragEnabled}
                canDeleteList={canDeleteList}
                onSelectTask={setSelectedTaskId}
                onCreateTask={handleCreateTask}
                onDeleteList={handleDeleteList}
              />
            ))}

            {/* Add Column */}
            {canEdit && (
              <div className="w-[82vw] max-w-80 shrink-0 snap-center sm:w-72">
                {addingList ? (
                  <form
                    onSubmit={handleCreateList}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <label htmlFor="new-list-title" className="sr-only">
                      Column title
                    </label>
                    <input
                      id="new-list-title"
                      type="text"
                      autoFocus
                      required
                      placeholder="Column title (e.g., QA Testing)"
                      value={newListTitle}
                      onChange={(e) => setNewListTitle(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <div className="mt-2.5 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setAddingList(false)}
                        className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        Add Column
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingList(true)}
                    className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/60 py-4 text-sm font-semibold text-slate-600 transition hover:border-indigo-400 hover:bg-white hover:text-indigo-700 dark:border-slate-800 dark:bg-slate-900/30 dark:text-slate-400 dark:hover:border-indigo-500/50 dark:hover:text-indigo-300"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" /> Add a list
                  </button>
                )}
              </div>
            )}
          </div>

          <DragOverlay>
            {activeTask && (
              <ul className="w-72 list-none">
                <TaskCard task={activeTask} canDrag={false} onSelect={() => {}} overlay />
              </ul>
            )}
          </DragOverlay>
        </DndContext>
      </div>

      {/* Rich Task Detail Modal */}
      {selectedTaskId && (
        <TaskDetailModal
          projectId={projectId}
          taskId={selectedTaskId}
          members={board.members}
          canEdit={canEdit}
          onClose={() => setSelectedTaskId(null)}
          onTaskChanged={() => void fetchBoard()}
        />
      )}

      {/* Team Members Modal */}
      {membersOpen && (
        <MembersModal
          projectId={projectId}
          myRole={board.project.myRole}
          members={board.members}
          onClose={() => setMembersOpen(false)}
          onUpdated={() => void fetchBoard()}
        />
      )}
    </div>
  );
}
