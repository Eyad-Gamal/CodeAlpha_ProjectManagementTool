'use client';

import React, { memo } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Calendar, GripVertical, MessageSquare, Paperclip } from 'lucide-react';
import type { TaskCardDTO, TaskPriority } from '@pmt/shared';

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  low: 'bg-slate-100 text-slate-700 dark:bg-slate-700/80 dark:text-slate-200',
  medium: 'bg-sky-100 text-sky-900 dark:bg-sky-500/15 dark:text-sky-300',
  high: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300',
  critical: 'bg-rose-100 text-rose-900 dark:bg-rose-500/15 dark:text-rose-300',
};

const PRIORITY_EDGE: Record<TaskPriority, string> = {
  low: 'border-l-slate-300 dark:border-l-slate-600',
  medium: 'border-l-sky-400 dark:border-l-sky-500',
  high: 'border-l-amber-400 dark:border-l-amber-500',
  critical: 'border-l-rose-500 dark:border-l-rose-500',
};

interface TaskCardProps {
  task: TaskCardDTO;
  canDrag: boolean;
  onSelect: (taskId: string) => void;
  overlay?: boolean;
}

export const TaskCard = memo(function TaskCard({
  task,
  canDrag,
  onSelect,
  overlay = false,
}: TaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: !canDrag || overlay,
    data: { type: 'task', task },
  });

  const style: React.CSSProperties | undefined = overlay
    ? undefined
    : {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
      };

  const isOverdue =
    Boolean(task.dueDate) &&
    new Date(task.dueDate!).getTime() < new Date(new Date().toDateString()).getTime();

  const formattedDue = task.dueDate
    ? new Date(task.dueDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null;

  return (
    <li
      ref={overlay ? undefined : setNodeRef}
      style={style}
      role="listitem"
      className={`group rounded-xl border border-slate-200/90 border-l-4 bg-white p-3 shadow-sm transition hover:border-indigo-300 hover:shadow-md dark:border-slate-800/90 dark:bg-slate-950/90 dark:hover:border-indigo-500/50 dark:hover:bg-slate-900 ${
        PRIORITY_EDGE[task.priority]
      } ${overlay ? 'rotate-2 shadow-2xl ring-2 ring-indigo-500/40' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelect(task.id)}
          className="flex-1 text-left text-sm font-medium leading-snug text-slate-900 transition hover:text-indigo-700 dark:text-slate-100 dark:hover:text-indigo-300"
        >
          {task.title}
        </button>

        {canDrag && !overlay && (
          <button
            type="button"
            aria-label={`Drag task ${task.title}`}
            {...attributes}
            {...listeners}
            className="flex h-8 w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 active:cursor-grabbing dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <GripVertical className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
        <span
          className={`rounded px-2 py-0.5 text-[11px] font-semibold capitalize ${
            PRIORITY_BADGE[task.priority]
          }`}
        >
          {task.priority}
        </span>

        {formattedDue && (
          <span
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
              isOverdue
                ? 'bg-rose-100 font-semibold text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <Calendar className="h-3 w-3" aria-hidden="true" />
            {isOverdue ? `Overdue ${formattedDue}` : formattedDue}
          </span>
        )}

        {task.commentsCount > 0 && (
          <span
            className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400"
            aria-label={`${task.commentsCount} comments`}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            {task.commentsCount}
          </span>
        )}

        {task.attachmentsCount > 0 && (
          <span
            className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400"
            aria-label={`${task.attachmentsCount} attachments`}
          >
            <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
            {task.attachmentsCount}
          </span>
        )}

        {task.assignees.length > 0 && (
          <span className="ml-auto flex -space-x-1.5">
            {task.assignees.slice(0, 3).map((assignee) => (
              <span
                key={assignee.id}
                title={assignee.name}
                className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-indigo-600 text-[10px] font-bold text-white dark:border-slate-950"
              >
                <span aria-hidden="true">
                  {assignee.name
                    .split(/\s+/)
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                <span className="sr-only">{assignee.name}</span>
              </span>
            ))}
            {task.assignees.length > 3 && (
              <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-slate-200 text-[10px] font-bold text-slate-700 dark:border-slate-950 dark:bg-slate-700 dark:text-slate-200">
                +{task.assignees.length - 3}
              </span>
            )}
          </span>
        )}
      </div>
    </li>
  );
});
