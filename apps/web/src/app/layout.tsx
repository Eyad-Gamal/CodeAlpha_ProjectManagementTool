import type { Metadata, Viewport } from 'next';
import './globals.css';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f6fb' },
    { media: '(prefers-color-scheme: dark)', color: '#020617' },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'KanbanFlow — Collaborative Project Management & Real-Time Kanban Boards',
    template: '%s | KanbanFlow',
  },
  description:
    'Organize team projects with real-time Kanban boards, drag-and-drop task cards, instant WebSocket synchronization, role-based access control, and enterprise-grade API security.',
  keywords: [
    'collaborative project management',
    'kanban board',
    'real-time task tracking',
    'team workflow software',
    'agile project management',
    'drag and drop kanban',
  ],
  authors: [{ name: 'KanbanFlow Team' }],
  creator: 'KanbanFlow',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: SITE_URL,
    siteName: 'KanbanFlow',
    title: 'KanbanFlow — Real-Time Collaborative Project Management',
    description:
      'High-performance Kanban boards with instant WebSocket sync, OWASP-hardened API security, and live project progress analytics.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'KanbanFlow — Real-Time Collaborative Project Management',
    description:
      'Drag-and-drop Kanban boards built for speed, security, and instant team collaboration.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-snippet': -1,
      'max-image-preview': 'large',
      'max-video-preview': -1,
    },
  },
};

const themeInitScript = `
(function(){
  try {
    var saved = localStorage.getItem('kf_theme');
    var preferDark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (preferDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = 'light';
    }
  } catch(e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
