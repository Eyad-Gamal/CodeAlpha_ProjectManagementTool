'use client';

import React, { useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import type { BoardListDTO, TaskPriority } from '@pmt/shared';
import { TaskCard } from './TaskCard';

interface KanbanColumnProps {
  list: BoardListDTO;
  canEdit: boolean;
  dragEnabled: boolean;
  canDeleteList: boolean;
  onSelectTask: (taskId: string) => void;
  onCreateTask: (listId: string, title: string, priority: TaskPriority) => Promise<void>;
  onDeleteList: (listId: string) => Promise<void>;
}

export function KanbanColumn({
  list,
  canEdit,
  dragEnabled,
  canDeleteList,
  onSelectTask,
  onCreateTask,
  onDeleteList,
}: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `list:${list.id}`,
    data: { type: 'list', listId: list.id },
  });

  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [submitting, setSubmitting] = useState(false);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await onCreateTask(list.id, title.trim(), priority);
      setTitle('');
      setPriority('medium');
      setAdding(false);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby={`col-title-${list.id}`}
      className={`flex max-h-full w-[82vw] max-w-80 shrink-0 snap-center flex-col rounded-2xl border p-3 transition sm:w-72 ${
        isOver
          ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/30 dark:bg-indigo-950/30'
          : 'border-slate-200/90 bg-slate-200/60 dark:border-slate-800 dark:bg-slate-900/75'
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          {list.isDoneColumn && (
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-label="Done column"
            />
          )}
          <h2
            id={`col-title-${list.id}`}
            className="text-sm font-bold text-slate-900 dark:text-white"
          >
            {list.title}
          </h2>
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 shadow-sm dark:bg-slate-800 dark:text-slate-300">
            {list.tasks.length}
          </span>
        </div>

        {canDeleteList && (
          <button
            type="button"
            title="Delete list"
            aria-label={`Delete list ${list.title}`}
            onClick={() => void onDeleteList(list.id)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <SortableContext
        items={list.tasks.map((t) => t.id)}
        strategy={verticalListSortingStrategy}
      >
        <ul
          ref={setNodeRef}
          className="kanban-scroll flex min-h-[110px] flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5"
        >
          {list.tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              canDrag={dragEnabled}
              onSelect={onSelectTask}
            />
          ))}
          {list.tasks.length === 0 && (
            <li className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-500">
              No cards yet. {canEdit ? 'Add one below or drag a card here.' : ''}
            </li>
          )}
        </ul>
      </SortableContext>

      {canEdit && (
        <div className="mt-3 pt-1">
          {adding ? (
            <form
              onSubmit={handleAdd}
              className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-950"
            >
              <label htmlFor={`add-card-${list.id}`} className="sr-only">
                Task title
              </label>
              <input
                id={`add-card-${list.id}`}
                type="text"
                autoFocus
                required
                placeholder="Task title..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <div className="flex items-center justify-between gap-2">
                <select
                  aria-label="Task priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Cancel add task"
                    onClick={() => setAdding(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {submitting ? '...' : 'Add'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-400 hover:bg-white/80 hover:text-indigo-700 dark:border-slate-700/80 dark:text-slate-400 dark:hover:border-indigo-500/50 dark:hover:bg-slate-800/50 dark:hover:text-indigo-300"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add a card
            </button>
          )}
        </div>
      )}
    </section>
  );
}
