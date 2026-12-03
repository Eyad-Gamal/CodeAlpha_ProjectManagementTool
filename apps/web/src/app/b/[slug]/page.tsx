import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Layers, MessageSquare, Paperclip, ArrowRight } from 'lucide-react';
import { JsonLd } from '@/components/seo/JsonLd';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

interface PublicBoardPayload {
  project: {
    id: string;
    slug: string;
    name: string;
    description: string;
    themeColor: string;
    updatedAt: string;
  };
  analytics: {
    totalTasks: number;
    doneTasks: number;
    completionPercentage: number;
  };
  lists: Array<{
    id: string;
    title: string;
    isDoneColumn: boolean;
    tasks: Array<{
      id: string;
      title: string;
      priority: string;
      dueDate: string | null;
      commentsCount: number;
      attachmentsCount: number;
    }>;
  }>;
}

async function fetchPublicBoard(slug: string): Promise<PublicBoardPayload | null> {
  try {
    const res = await fetch(`${API_URL}/api/v1/public/projects/${encodeURIComponent(slug)}`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: PublicBoardPayload };
    return json.data ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const board = await fetchPublicBoard(slug);
  if (!board) {
    return {
      title: 'Public Board Not Found',
      robots: { index: false, follow: false },
    };
  }

  return {
    title: `${board.project.name} — Public Roadmap`,
    description:
      board.project.description ||
      `Live read-only Kanban roadmap for ${board.project.name} (${board.analytics.completionPercentage}% complete).`,
    alternates: { canonical: `/b/${board.project.slug}` },
    openGraph: {
      title: `${board.project.name} | KanbanFlow Public Board`,
      description:
        board.project.description ||
        `${board.analytics.doneTasks}/${board.analytics.totalTasks} tasks completed.`,
      url: `${SITE_URL}/b/${board.project.slug}`,
    },
  };
}

const PRIORITY_STYLES: Record<string, string> = {
  low: 'bg-slate-100 text-slate-700 dark:bg-slate-700/80 dark:text-slate-200',
  medium: 'bg-sky-100 text-sky-900 dark:bg-sky-500/15 dark:text-sky-300',
  high: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300',
  critical: 'bg-rose-100 text-rose-900 dark:bg-rose-500/15 dark:text-rose-300',
};

const PRIORITY_EDGE: Record<string, string> = {
  low: 'border-l-slate-400',
  medium: 'border-l-sky-500',
  high: 'border-l-amber-500',
  critical: 'border-l-rose-500',
};

export default async function PublicBoardPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const board = await fetchPublicBoard(slug);
  if (!board) notFound();

  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      {
        '@type': 'ListItem',
        position: 2,
        name: board.project.name,
        item: `${SITE_URL}/b/${board.project.slug}`,
      },
    ],
  };

  return (
    <>
      <JsonLd data={breadcrumb} />
      <div className="min-h-screen bg-[#f4f6fb] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <header className="border-b border-slate-200 bg-white/95 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: board.project.themeColor }}
                aria-label="KanbanFlow Home"
              >
                <Layers className="h-5 w-5" />
              </Link>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold text-slate-900 sm:text-xl dark:text-white">
                    {board.project.name}
                  </h1>
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    Public Read-Only
                  </span>
                </div>
                {board.project.description && (
                  <p className="mt-0.5 text-xs text-slate-600 sm:text-sm dark:text-slate-400">
                    {board.project.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:w-auto sm:justify-end">
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Progress: {board.analytics.doneTasks}/{board.analytics.totalTasks} (
                  {board.analytics.completionPercentage}%)
                </p>
                <div
                  role="progressbar"
                  aria-label="Project progress"
                  aria-valuenow={board.analytics.completionPercentage}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="mt-1 h-2 w-36 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500"
                    style={{ width: `${board.analytics.completionPercentage}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ThemeToggle />
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 sm:text-sm"
                >
                  Create Board <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </header>

        <main className="kanban-scroll mx-auto max-w-7xl overflow-x-auto px-4 py-6 sm:px-6 sm:py-8">
          <div className="flex snap-x snap-mandatory gap-4 sm:snap-none sm:gap-5">
            {board.lists.map((list) => (
              <section
                key={list.id}
                className="w-[82vw] max-w-80 shrink-0 snap-center rounded-2xl border border-slate-200 bg-slate-200/60 p-3.5 sm:w-72 dark:border-slate-800 dark:bg-slate-900/70"
              >
                <div className="mb-3.5 flex items-center justify-between">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">{list.title}</h2>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700 shadow-sm dark:bg-slate-800 dark:text-slate-300">
                    {list.tasks.length}
                  </span>
                </div>

                <ul className="space-y-2.5">
                  {list.tasks.map((task) => (
                    <li
                      key={task.id}
                      className={`rounded-xl border border-slate-200 border-l-4 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-950/80 ${
                        PRIORITY_EDGE[task.priority] ?? PRIORITY_EDGE.medium
                      }`}
                    >
                      <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {task.title}
                      </h3>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold capitalize ${
                            PRIORITY_STYLES[task.priority] ?? PRIORITY_STYLES.medium
                          }`}
                        >
                          {task.priority}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageSquare className="h-3.5 w-3.5" /> {task.commentsCount}
                        </span>
                        {task.attachmentsCount > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Paperclip className="h-3.5 w-3.5" /> {task.attachmentsCount}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </main>
      </div>
    </>
  );
}
