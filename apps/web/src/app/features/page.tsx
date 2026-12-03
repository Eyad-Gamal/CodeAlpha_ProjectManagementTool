import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Shield, Gauge, Globe, Layers } from 'lucide-react';
import { JsonLd } from '@/components/seo/JsonLd';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

export const metadata: Metadata = {
  title: 'Security, Performance & SEO Architecture',
  description:
    'Deep dive into KanbanFlow backend security (OWASP API Top 10, Argon2id, RBAC, Anti-IDOR), O(1) LexoRank performance, and technical SEO architecture.',
  alternates: { canonical: '/features' },
};

const breadcrumbSchema = {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
    { '@type': 'ListItem', position: 2, name: 'Features & Architecture', item: `${SITE_URL}/features` },
  ],
};

export default function FeaturesPage() {
  return (
    <>
      <JsonLd data={breadcrumbSchema} />
      <div className="min-h-screen bg-[#f4f6fb] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <header className="border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90">
          <nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
            <Link href="/" className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <Layers className="h-5 w-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              KanbanFlow
            </Link>
            <div className="flex items-center gap-3">
              <ThemeToggle />
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-600 dark:text-slate-300 dark:hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
              </Link>
            </div>
          </nav>
        </header>

        <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
            Security, Performance &amp; SEO Architecture
          </h1>
          <p className="mt-4 text-base text-slate-600 sm:text-lg dark:text-slate-300">
            Every layer of KanbanFlow is engineered to protect collaborative team workspaces while
            delivering sub-100ms drag-and-drop responsiveness and clean search engine indexing.
          </p>

          <div className="mt-10 space-y-6 sm:mt-12 sm:space-y-8">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center gap-3 text-indigo-600 dark:text-indigo-400">
                <Shield className="h-6 w-6" aria-hidden="true" />
                <h2 className="text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                  Backend &amp; API Security
                </h2>
              </div>
              <ul className="mt-4 grid gap-3 text-sm text-slate-600 sm:grid-cols-2 dark:text-slate-300">
                <li>&bull; Native Argon2id password hashing + constant-time timing equalization</li>
                <li>&bull; Short-lived JWT Access Tokens + HttpOnly Refresh Token Rotation</li>
                <li>&bull; Refresh Token Reuse Detection revoking compromised token families</li>
                <li>&bull; Project-Scoped Anti-IDOR / Anti-BOLA cross-entity validation</li>
                <li>&bull; Strict Zod `.strict()` schemas blocking Mass Assignment attacks</li>
                <li>&bull; Multi-tier Redis rate limiting &amp; Magic-Bytes file upload verification</li>
              </ul>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center gap-3 text-emerald-600 dark:text-emerald-400">
                <Gauge className="h-6 w-6" aria-hidden="true" />
                <h2 className="text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                  High-Performance Engineering
                </h2>
              </div>
              <ul className="mt-4 grid gap-3 text-sm text-slate-600 sm:grid-cols-2 dark:text-slate-300">
                <li>&bull; Base-62 LexoRank Fractional Indexing for O(1) card movement</li>
                <li>&bull; Versioned Board Cache with pre-computed Gzip &amp; Weak ETag (`304`)</li>
                <li>&bull; Monotonic UUIDv7 keys &amp; composite database indexes (Zero N+1)</li>
                <li>&bull; Slim Board Projections + lazy Task Modal details loading</li>
                <li>&bull; Optimistic Concurrency Control (`version`) &amp; Idempotency Keys</li>
                <li>&bull; Delta-only Socket.io room broadcasts + Optimistic UI updates</li>
              </ul>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center gap-3 text-sky-600 dark:text-sky-400">
                <Globe className="h-6 w-6" aria-hidden="true" />
                <h2 className="text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
                  Technical SEO &amp; Accessibility
                </h2>
              </div>
              <ul className="mt-4 grid gap-3 text-sm text-slate-600 sm:grid-cols-2 dark:text-slate-300">
                <li>&bull; SSR/SSG public pages &amp; dynamic public read-only board previews</li>
                <li>&bull; Schema.org JSON-LD (`SoftwareApplication`, `FAQPage`, `BreadcrumbList`)</li>
                <li>&bull; Automated `sitemap.xml` &amp; `robots.txt` + `X-Robots-Tag: noindex` on `/app/*`</li>
                <li>&bull; Semantic lists, ≥36px mobile touch targets &amp; Light/Dark WCAG contrast</li>
              </ul>
            </section>
          </div>
        </main>
      </div>
    </>
  );
}
