import Link from 'next/link';
import {
  ShieldCheck,
  Zap,
  Layers,
  Users,
  Bell,
  Lock,
  ArrowRight,
  CheckCircle2,
  Activity,
} from 'lucide-react';
import { JsonLd } from '@/components/seo/JsonLd';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

const softwareSchema = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'KanbanFlow',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  url: SITE_URL,
  description:
    'Collaborative project management tool with real-time Kanban boards, drag-and-drop task cards, WebSockets sync, RBAC permissions, and enterprise API security.',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  featureList: [
    'Real-time Drag-and-Drop Kanban Boards',
    'Instant Socket.io Synchronization',
    'Role-Based Access Control (Owner, Admin, Member, Viewer)',
    'OWASP-Hardened REST API with Argon2id & Refresh Token Rotation',
    'Live Project Completion Progress Analytics',
  ],
};

const orgSchema = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'KanbanFlow',
  url: SITE_URL,
};

const faqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'How does real-time Kanban synchronization work?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'KanbanFlow uses authenticated Socket.io project rooms and O(1) LexoRank fractional indexing so when a teammate drags a card between lists, every connected member sees the delta update instantly without reloading.',
      },
    },
    {
      '@type': 'Question',
      name: 'How are team projects secured on the backend?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Every request enforces Argon2id password hashing, short-lived JWTs with HttpOnly Refresh Token Rotation & Reuse Detection, strict Zod validation, project-scoped Anti-IDOR checks, Redis rate limiting, and magic-byte attachment verification.',
      },
    },
    {
      '@type': 'Question',
      name: 'What roles and permissions are supported?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Projects support Owner, Admin, Member, and Viewer (Read-Only) roles with instant cache invalidation and immediate WebSocket room eviction upon member removal.',
      },
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <JsonLd data={softwareSchema} />
      <JsonLd data={orgSchema} />
      <JsonLd data={faqSchema} />

      <div className="min-h-screen bg-[#f4f6fb] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        {/* Responsive Mobile-Safe Navigation */}
        <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
          <nav
            aria-label="Primary Navigation"
            className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-6 sm:py-4"
          >
            <Link
              href="/"
              className="flex shrink-0 items-center gap-2 text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-500/25 sm:h-9 sm:w-9">
                <Layers className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              </span>
              <span>KanbanFlow</span>
            </Link>

            <div className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex dark:text-slate-300">
              <Link href="/features" className="transition hover:text-indigo-600 dark:hover:text-white">
                Features &amp; Security
              </Link>
              <Link href="/b/kanbanflow-v2-launch" className="transition hover:text-indigo-600 dark:hover:text-white">
                Public Demo Board
              </Link>
              <a href="#faq" className="transition hover:text-indigo-600 dark:hover:text-white">
                FAQ
              </a>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <ThemeToggle />
              <Link
                href="/login"
                className="whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 sm:px-3.5 sm:text-sm dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700 sm:px-4 sm:text-sm"
              >
                Start Free
                <ArrowRight className="hidden h-4 w-4 sm:inline" aria-hidden="true" />
              </Link>
            </div>
          </nav>
        </header>

        <main>
          {/* Hero Section */}
          <section className="relative overflow-hidden px-4 pb-16 pt-14 sm:px-6 sm:pb-20 sm:pt-24">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 -z-10 mx-auto h-80 max-w-4xl rounded-full bg-indigo-500/10 blur-3xl dark:bg-indigo-600/15"
            />
            <div className="mx-auto max-w-5xl text-center">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-700 shadow-sm sm:text-xs dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                OWASP-Hardened API &middot; Real-Time Sync &middot; Mobile-First Kanban
              </div>

              <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl dark:text-white">
                Ship Team Projects Faster with{' '}
                <span className="bg-gradient-to-r from-indigo-600 via-sky-600 to-emerald-600 bg-clip-text text-transparent dark:from-indigo-400 dark:via-sky-400 dark:to-emerald-400">
                  Real-Time Kanban Boards
                </span>
              </h1>

              <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
                Organize workflows into customizable columns, drag and drop tasks with 0ms
                optimistic updates, collaborate inside task discussions, and protect every endpoint
                with enterprise-grade RBAC and Anti-IDOR security.
              </p>

              <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:mt-10 sm:flex-row sm:items-center sm:gap-4">
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-7 py-3.5 text-base font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-700"
                >
                  Create Your Workspace
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Link>
                <Link
                  href="/b/kanbanflow-v2-launch"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-7 py-3.5 text-base font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-slate-800"
                >
                  Explore Public Board
                </Link>
              </div>
            </div>

            {/* Visual Kanban Preview with Left Priority Edges (Zero External Images -> Instant LCP) */}
            <div className="mx-auto mt-12 max-w-6xl rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-slate-900/5 sm:mt-16 sm:p-5 dark:border-slate-800 dark:bg-slate-900/80">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <span className="h-3 w-3 rounded-full bg-indigo-600" />
                  <span className="font-semibold text-slate-900 dark:text-white">Product Launch Sprint</span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                    Live Sync
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs font-medium text-slate-600 dark:text-slate-400">
                  <span>Progress: 67%</span>
                  <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-200 sm:w-32 dark:bg-slate-800">
                    <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500" />
                  </div>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {[
                  {
                    col: 'To Do',
                    cards: [
                      {
                        title: 'Configure Redis Cluster Failover',
                        priority: 'High',
                        edge: 'border-l-amber-400',
                        badge: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300',
                      },
                      {
                        title: 'Lighthouse CI Performance Budget',
                        priority: 'Medium',
                        edge: 'border-l-sky-400',
                        badge: 'bg-sky-100 text-sky-900 dark:bg-sky-500/15 dark:text-sky-300',
                      },
                    ],
                  },
                  {
                    col: 'In Progress',
                    cards: [
                      {
                        title: 'Optimistic Drag & Drop with LexoRank',
                        priority: 'Critical',
                        edge: 'border-l-rose-500',
                        badge: 'bg-rose-100 text-rose-900 dark:bg-rose-500/15 dark:text-rose-300',
                      },
                    ],
                  },
                  {
                    col: 'Done',
                    cards: [
                      {
                        title: 'Argon2id Auth + Token Reuse Detection',
                        priority: 'Critical',
                        edge: 'border-l-rose-500',
                        badge: 'bg-rose-100 text-rose-900 dark:bg-rose-500/15 dark:text-rose-300',
                      },
                      {
                        title: 'Project-Scoped Anti-IDOR RBAC Guard',
                        priority: 'High',
                        edge: 'border-l-amber-400',
                        badge: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300',
                      },
                    ],
                  },
                ].map((column) => (
                  <div
                    key={column.col}
                    className="rounded-xl border border-slate-200/80 bg-slate-100/80 p-3 dark:border-slate-800 dark:bg-slate-950/70"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
                        {column.col}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 shadow-sm dark:bg-slate-800 dark:text-slate-300">
                        {column.cards.length}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {column.cards.map((card) => (
                        <div
                          key={card.title}
                          className={`rounded-lg border border-slate-200 border-l-4 bg-white p-3 shadow-sm dark:border-slate-800/90 dark:bg-slate-900 ${card.edge}`}
                        >
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {card.title}
                          </p>
                          <span
                            className={`mt-2 inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${card.badge}`}
                          >
                            {card.priority}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Pillars Grid */}
          <section className="border-t border-slate-200/80 bg-white px-4 py-16 sm:px-6 sm:py-20 dark:border-slate-800/80 dark:bg-slate-900/40">
            <div className="mx-auto max-w-7xl">
              <div className="mx-auto max-w-2xl text-center">
                <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
                  Engineered for Speed, Security &amp; Real-Time Collaboration
                </h2>
                <p className="mt-3 text-slate-600 dark:text-slate-400">
                  Built from the ground up with production architecture across database, API,
                  WebSockets, and mobile-first UI.
                </p>
              </div>

              <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {[
                  {
                    icon: Zap,
                    title: 'O(1) LexoRank & Versioned Board Cache',
                    desc: 'Moving a task updates a single row using fractional indexing. Versioned pre-gzip board caching & ETag 304 deliver 0-DB-query board loads.',
                  },
                  {
                    icon: Lock,
                    title: 'OWASP API Security Hardening',
                    desc: 'Argon2id hashing, HttpOnly Refresh Token Rotation with Reuse Detection, strict Zod validation, Helmet CSP, and Multi-Tier Rate Limiting.',
                  },
                  {
                    icon: ShieldCheck,
                    title: 'Project-Scoped RBAC & Anti-IDOR',
                    desc: 'Every query is strictly scoped to authorized project membership with cached RBAC lookups and instant Socket room revocation on member removal.',
                  },
                  {
                    icon: Activity,
                    title: 'Real-Time Socket.io Delta Sync',
                    desc: 'Authenticated WebSocket rooms broadcast lightweight deltas when cards move, comments arrive, or progress percentages update.',
                  },
                  {
                    icon: Users,
                    title: 'Granular Team Roles & Mobile Kanban',
                    desc: 'Snap-scrolling columns on mobile, touch drag-and-drop, priority edges, Mine filter, and Owner/Admin/Member/Viewer roles.',
                  },
                  {
                    icon: Bell,
                    title: 'Instant Notifications & Audit Log',
                    desc: 'Every task movement, assignment, attachment upload, and comment is recorded in a human-readable Activity Log with real-time alerts.',
                  },
                ].map((feature) => (
                  <article
                    key={feature.title}
                    className="rounded-2xl border border-slate-200 bg-[#f8fafc] p-6 transition hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/70 dark:hover:border-indigo-500/40"
                  >
                    <feature.icon className="h-7 w-7 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                    <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {feature.desc}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* FAQ Section */}
          <section id="faq" className="px-4 py-16 sm:px-6 sm:py-20">
            <div className="mx-auto max-w-4xl">
              <h2 className="text-center text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
                Frequently Asked Questions
              </h2>
              <div className="mt-10 space-y-4">
                {faqSchema.mainEntity.map((item) => (
                  <article
                    key={item.name}
                    className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      {item.name}
                    </h3>
                    <p className="mt-2 pl-7 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.acceptedAnswer.text}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </section>
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 py-10 sm:px-6 dark:border-slate-800 dark:bg-slate-950">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 text-sm text-slate-600 sm:flex-row dark:text-slate-400">
            <p>&copy; {new Date().getFullYear()} KanbanFlow &middot; CodeAlpha Collaborative Project Management Tool.</p>
            <div className="flex gap-6">
              <Link href="/features" className="hover:text-indigo-600 dark:hover:text-white">
                Architecture
              </Link>
              <Link href="/b/kanbanflow-v2-launch" className="hover:text-indigo-600 dark:hover:text-white">
                Public Demo
              </Link>
              <Link href="/login" className="hover:text-indigo-600 dark:hover:text-white">
                Sign In
              </Link>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
