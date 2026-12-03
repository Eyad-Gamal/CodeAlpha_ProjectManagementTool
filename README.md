<div align="center">

# KanbanFlow — Collaborative Project Management Tool

### Real-Time Kanban Boards · Enterprise OWASP API Security · Sub-40ms Performance · Technical SEO

[![Node.js](https://img.shields.io/badge/Node.js-22%2B%20%2F%2024%20LTS-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x%20Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15%20App%20Router-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![Express.js](https://img.shields.io/badge/Express.js-REST%20API%20v1-404D59?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![Socket.io](https://img.shields.io/badge/Socket.io-v4%20Real--Time-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://socket.io/)
[![Prisma](https://img.shields.io/badge/Prisma-PostgreSQL%20%2F%20SQLite-2D3748?style=for-the-badge&logo=prisma&logoColor=white)](https://www.prisma.io/)
[![Redis](https://img.shields.io/badge/Redis-Cache%20%26%20Rate%20Limit-DC382D?style=for-the-badge&logo=redis&logoColor=white)](https://redis.io/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-Light%20%2F%20Dark-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

**CodeAlpha Internship — Task 3 (`CodeAlpha_ProjectManagementTool`)**

[Features](#-core-features) · [Architecture](#-system-architecture) · [Security](#-backend--api-security-owasp-api-top-10) · [Performance](#-high-performance-engineering--benchmarks) · [SEO](#-technical--on-page-seo) · [API Reference](#-rest-api--websocket-reference) · [Quick Start](#-quick-start)

</div>

---

## Overview

**KanbanFlow** is a production-grade, collaborative project management platform inspired by Trello and Asana. Teams can create shared workspaces, organize tasks across customizable Kanban columns, drag and drop cards with **0ms Optimistic UI**, collaborate through real-time task discussions and secure file attachments, and track live project completion analytics.

Unlike typical demo boards, KanbanFlow is engineered from the ground up around **four production pillars**:
1. **Hardened Backend & API Security** (OWASP API Top 10: Native Argon2id, Refresh Token Rotation with Reuse Detection, Project-Scoped Anti-IDOR/BOLA, RBAC, Magic-Bytes Upload Validation, Hardened Socket.io Rooms).
2. **Sub-40ms API Performance** (O(1) Base-62 LexoRank Fractional Indexing, Versioned Pre-Compressed Gzip Board Cache, Weak ETag `304`, Monotonic UUIDv7, Composite Indexes, Optimistic Concurrency Control, Idempotency Keys).
3. **Mobile-First & Accessible UI/UX** (Snap-scrolling mobile columns, Touch Drag-and-Drop, Live cross-column drop previews, Light/Dark theme switcher with zero FOUC, WCAG-accessible controls).
4. **Technical & On-Page SEO** (SSR/SSG public landing & architecture pages, optional indexable Public Read-Only Showcase Boards, JSON-LD Schema.org structured data, dynamic `sitemap.xml` & `robots.txt`, strict `noindex` on private routes).

---

## Core Features

| Area | Capabilities |
| :--- | :--- |
| **Workspaces & Projects** | Create team projects with custom accent colors, descriptions, default Kanban columns (`To Do`, `In Progress`, `In Review`, `Done`), and `private` or `public_readonly` visibility. |
| **Interactive Kanban Board** | Drag-and-drop task cards across and within columns with `@dnd-kit` (Pointer, Touch & Keyboard sensors), live `onDragOver` preview, `0ms` optimistic UI with rollback, priority left-edge indicators, and automatic overdue due-date highlighting. |
| **Real-Time Collaboration** | Authenticated Socket.io project rooms broadcast lightweight delta events (`task_moved`, `task_created`, `comment_added`, `analytics_updated`) instantly to every teammate without reloading. |
| **Rich Task Detail Modal** | Edit title, description, priority, and due date (with Optimistic Concurrency `version`), toggle multiple assignees, post/receive real-time comments with cursor pagination (`Load older comments`), upload/download verified attachments, and inspect a human-readable chronological **Activity Log**. |
| **Analytics & Filtering** | Live **Project Completion Progress Bar %** (based on Done columns), priority counts breakdown, instant title search, priority filter, and one-click **"Mine"** filter (automatically pauses dragging while filters are active). |
| **Role-Based Access Control** | Strict **Owner**, **Admin**, **Member**, and **Viewer (Read-Only)** roles with instant cache invalidation and immediate WebSocket room eviction (`membership_revoked`) on removal. |
| **Mobile-First & Theming** | `82vw` snap-scrolling columns on mobile (`snap-x snap-mandatory`), mobile-safe responsive headers, bottom-sheet modals with `Escape` & backdrop close, and zero-FOUC **Light / Dark Mode** toggle. |

---

## System Architecture

```mermaid
flowchart TB
    subgraph Clients["Clients & Search Crawlers"]
        Browser["User Browser (Next.js App + Optimistic UI + Socket.io)"]
        Crawler["Search Crawlers (Googlebot / Bingbot)"]
    end

    subgraph Web["Frontend — apps/web (Next.js 15 App Router)"]
        PublicSEO["Public SSR/SSG Pages (/, /features, /b/slug, sitemap.xml)"]
        KanbanApp["Protected Workspace (/app, Kanban Board, Task Modal)"]
    end

    subgraph API["Backend — apps/api (Node.js + Express + Socket.io)"]
        SecPipe["Security Pipeline (Helmet, CORS, Rate Limit, JWT, Zod Strict)"]
        RBAC["RBAC & Anti-IDOR Guard (Redis/LRU Cached Membership)"]
        Rest["Modular REST API v1 + Versioned Pre-Gzip Board Cache"]
        WS["Socket.io Server (JWT Handshake + Authorized Rooms)"]
    end

    subgraph Data["Data & Storage Layer"]
        Cache[("Redis 7 / Bounded LRU Fallback")]
        DB[("PostgreSQL 16 / SQLite Dev (Prisma ORM)")]
        Files[("Isolated Attachment Storage (UUID + Magic Bytes)")]
    end

    Browser --> Web
    Crawler --> PublicSEO
    KanbanApp -->|"HTTPS REST /api/v1"| SecPipe
    KanbanApp <-->|"WSS Socket.io"| WS
    SecPipe --> RBAC --> Rest
    Rest --> Cache
    Rest --> DB
    Rest --> Files
    WS --> Cache
    WS --> DB
```

### Real-Time Drag-and-Drop Flow (O(1) LexoRank + OCC)

```mermaid
sequenceDiagram
    actor UserA as "User A (Dragging Card)"
    participant API as "Express REST API v1"
    participant DB as "Database (ACID TX)"
    participant WS as "Socket.io Project Room"
    actor UserB as "User B (Same Board)"

    UserA->>UserA: "1. Optimistic UI Move (0ms visual update)"
    UserA->>API: "2. PATCH /projects/:id/tasks/:taskId/move (targetListId, prevRank, nextRank, version)"
    API->>API: "3. JWT Auth + Zod Strict + RBAC + Cross-Project Anti-IDOR Check"
    API->>DB: "4. Compute O(1) LexoRank + Verify version (OCC) + Update 1 Row + Log Activity"
    DB-->>API: "5. Commit & Bump Board Cache Version"
    API-->>UserA: "6. 200 OK (Confirmed rank, new version & updated analytics)"
    API->>WS: "7. Emit delta 'task_moved' & 'analytics_updated' (excluding sender socket)"
    WS-->>UserB: "8. Instant live board update (no refresh)"
```

---

## Database Schema (ERD)

Monotonic **UUIDv7** primary keys prevent sequential ID enumeration while preserving B-Tree index locality. Composite indexes (`(project_id, user_id)`, `(project_id, list_id, position_rank)`, `(task_id, created_at)`, `(user_id, is_read, created_at)`) eliminate full-table scans on hot paths.

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : "rotates sessions"
    USERS ||--o{ PROJECTS : "owns"
    USERS ||--o{ PROJECT_MEMBERS : "joins"
    PROJECTS ||--o{ PROJECT_MEMBERS : "has members"
    PROJECTS ||--o{ BOARD_LISTS : "has columns"
    BOARD_LISTS ||--o{ TASKS : "contains"
    PROJECTS ||--o{ TASKS : "scopes"
    TASKS ||--o{ TASK_ASSIGNEES : "assigned to"
    USERS ||--o{ TASK_ASSIGNEES : "works on"
    TASKS ||--o{ TASK_COMMENTS : "discusses"
    TASKS ||--o{ TASK_ATTACHMENTS : "stores files"
    PROJECTS ||--o{ ACTIVITY_LOGS : "audits"
    USERS ||--o{ NOTIFICATIONS : "receives"
```

- Local development schema: [`apps/api/prisma/schema.prisma`](apps/api/prisma/schema.prisma)
- Production PostgreSQL schema: [`apps/api/prisma/schema.postgresql.prisma`](apps/api/prisma/schema.postgresql.prisma)

---

## Backend & API Security (OWASP API Top 10)

| Threat / Standard | Implemented Defense | Source |
| :--- | :--- | :--- |
| **Password Cracking & Timing Attacks** | Native Node.js **Argon2id** (`64 MiB`, `t=3`, `p=1`) + `crypto.timingSafeEqual` + dummy password verification to prevent email enumeration. | [`crypto.ts`](apps/api/src/utils/crypto.ts) |
| **Session Hijacking & Token Replay** | Short-lived JWT Access Tokens (`15m`, stored strictly in browser memory — never `localStorage`) + `HttpOnly; SameSite=Strict` Refresh Cookies stored as SHA-256 hashes with **Refresh Token Rotation & Family Reuse Detection**. | [`auth.service.ts`](apps/api/src/modules/auth/auth.service.ts) |
| **Brute Force & Credential Stuffing** | Account Lockout (`429`) after 5 consecutive failed logins + **Multi-Tier Rate Limiter** (Auth / Write / Read / Uploads) backed by Redis or bounded LRU. | [`rateLimit.ts`](apps/api/src/middlewares/rateLimit.ts) |
| **BOLA / IDOR (Broken Object-Level Auth)** | Every query enforces `project_id = :authorizedProjectId`; moving a task validates `task.projectId === targetList.projectId` inside the transaction so foreign list IDs are rejected. | [`rbac.ts`](apps/api/src/middlewares/rbac.ts), [`tasks.service.ts`](apps/api/src/modules/tasks/tasks.service.ts) |
| **BFLA / Privilege Escalation** | Central permission matrix (`canManageTargetMember`) blocks non-owners from promoting/removing admins or removing the project owner. | [`rbac.ts`](packages/shared/src/rbac.ts) |
| **Mass Assignment & Injection** | Strict Zod `.strict()` schemas on `body`, `params`, and `query` + parameterized Prisma queries + `sanitize-html` XSS stripping + `hpp` + `50kb` JSON body limit. | [`schemas.ts`](packages/shared/src/schemas.ts), [`validate.ts`](apps/api/src/middlewares/validate.ts) |
| **Malicious File Uploads** | Inspects true **Magic Bytes** (`PNG`, `JPEG`, `WebP`, `PDF`, safe `TXT/MD`), explicitly rejects spoofed `SVG/HTML/JS`, stores files outside `public` with UUID keys, and serves authenticated downloads with `Content-Disposition: attachment` & `X-Content-Type-Options: nosniff`. | [`sanitize.ts`](apps/api/src/utils/sanitize.ts), [`attachments.routes.ts`](apps/api/src/modules/attachments/attachments.routes.ts) |
| **WebSocket Hijacking & Stale Access** | Mandatory JWT verification in `io.use()` handshake, DB/cache membership verification before `join_project_room`, per-socket event flood limits, and **instant room eviction** (`membership_revoked`) on member removal. | [`socket.ts`](apps/api/src/realtime/socket.ts) |
| **Information Leakage & Headers** | `helmet` (CSP, HSTS, `X-Frame-Options: DENY`), strict CORS whitelist, `pino` automatic secret redaction, and **RFC 7807 Problem Details** error responses with `X-Request-Id` (zero stack traces in production). | [`app.ts`](apps/api/src/app.ts), [`errorHandler.ts`](apps/api/src/middlewares/errorHandler.ts) |

### RBAC Permission Matrix

| Capability | Owner | Admin | Member | Viewer |
| :--- | :---: | :---: | :---: | :---: |
| Read board, tasks, comments & activity | ✅ | ✅ | ✅ | ✅ |
| Download task attachments | ✅ | ✅ | ✅ | ✅ |
| Create / edit / drag-and-drop tasks & comments | ✅ | ✅ | ✅ | ❌ |
| Create / reorder columns & upload attachments | ✅ | ✅ | ✅ | ❌ |
| Delete columns & invite/remove members | ✅ | ✅ *(non-admin/owner)* | ❌ | ❌ |
| Promote/demote admins & delete project | ✅ | ❌ | ❌ | ❌ |

---

## High-Performance Engineering & Benchmarks

- **O(1) Fractional Indexing (`LexoRank`):** Moving a card between any two cards updates a **single database row** (`packages/shared/src/lexorank.ts`) with automatic background rebalancing if rank strings ever grow long.
- **Versioned Pre-Gzip Board Cache:** Every mutation increments a per-project version key (`bv:{projectId}`). `GET /board` caches the serialized JSON, pre-compressed `gzip` buffer, and Weak `ETag` under `board:{projectId}:{role}:{version}` — achieving **0 DB queries** and **0 re-compression CPU** on cache hits with zero stale-cache race conditions ([`boardCache.ts`](apps/api/src/utils/boardCache.ts)).
- **Slim Board Projection:** `GET /board` omits bulky task descriptions & full comment threads, loading them lazily when opening the Task Detail Modal.
- **Concurrency & Reliability:** Optimistic Concurrency Control (`version` → `409 Conflict`), optional `Idempotency-Key` header for safe `POST` retries, and Cursor-Based Pagination for comments, activities, and notifications.

### Measured Local Benchmark Results
Measured using [`apps/api/tests/load-benchmark.mjs`](apps/api/tests/load-benchmark.mjs) (`200` requests @ `20` concurrent connections on a single local machine):

| Endpoint | Before Board Cache | With Versioned Pre-Gzip Cache | Improvement |
| :--- | :--- | :--- | :---: |
| **`GET /api/v1/projects/:id/board` (`200 JSON`)** | 267 req/s · P50 73.2ms · P95 113.3ms | **1,100 req/s · P50 15.3ms · P95 36.0ms** | **4.1× Throughput** |
| **`GET /api/v1/projects/:id/board` (`304 ETag`)** | 845 req/s · P50 21.9ms · P95 35.6ms | **1,494 req/s · P50 13.0ms · P95 15.3ms** | **1.8× Throughput** |

### Production Frontend Bundle Footprint (`next build`)
- Public Landing (`/`), Architecture (`/features`), and Public Showcase Board (`/b/[slug]`): **894 B** route size · **108 kB** First Load JS.
- Zero external blocking fonts (instant system font stack → **CLS = 0**) and automatic AVIF/WebP image configuration.

---

## Technical & On-Page SEO

| SEO Layer | Implementation | Source |
| :--- | :--- | :--- |
| **Indexable Public Pages (SSG/SSR)** | Pre-rendered `/` Landing Page, `/features` Architecture Guide, and Server-Rendered `/b/[slug]` Public Read-Only Boards with dynamic `generateMetadata()`. | [`page.tsx`](apps/web/src/app/page.tsx), [`b/[slug]/page.tsx`](apps/web/src/app/b/%5Bslug%5D/page.tsx) |
| **Structured Data (JSON-LD)** | Schema.org `SoftwareApplication`, `Organization`, `FAQPage`, and `BreadcrumbList` safely serialized against script-tag breakout. | [`JsonLd.tsx`](apps/web/src/components/seo/JsonLd.tsx) |
| **Crawl Budget & Privacy** | Dynamic [`sitemap.xml`](apps/web/src/app/sitemap.ts) (auto-includes public showcase boards), [`robots.txt`](apps/web/src/app/robots.ts), and strict `X-Robots-Tag: noindex, nofollow, noarchive` HTTP headers on `/app/*` and `/api/*`. | [`next.config.ts`](apps/web/next.config.ts), [`app.ts`](apps/api/src/app.ts) |
| **Metadata & Social Cards** | Unique `<title>`, `<meta description>`, canonical URLs, Open Graph, Twitter Cards, semantic HTML5 landmarks, and WCAG-compliant contrast in Light & Dark modes. | [`layout.tsx`](apps/web/src/app/layout.tsx) |

---

## REST API & WebSocket Reference

### REST API (`/api/v1`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health/live`, `/health/ready` | Public | Liveness & DB/Cache readiness probes |
| `POST` | `/api/v1/auth/register` | Public (Rate-limited) | Register user (Argon2id + HttpOnly refresh cookie) |
| `POST` | `/api/v1/auth/login` | Public (Rate-limited) | Login with lockout protection & timing equalization |
| `POST` | `/api/v1/auth/refresh` | Cookie + Origin check | Rotate refresh token & detect token family reuse |
| `POST` | `/api/v1/auth/logout` | Cookie + Origin check | Revoke refresh token & clear cookie |
| `GET` | `/api/v1/auth/me` | Auth | Current authenticated user profile |
| `GET` | `/api/v1/public/projects/:slug` | Public | SEO read-only public board (strips private emails) |
| `GET` / `POST` | `/api/v1/projects` | Auth | List user projects / create project with default columns |
| `GET` | `/api/v1/projects/:projectId/board` | Viewer+ | Cached slim board payload (`ETag` + pre-gzip + analytics) |
| `PATCH` / `DELETE` | `/api/v1/projects/:projectId` | Admin+ / Owner | Update project settings or delete project |
| `POST` / `PATCH` / `DELETE` | `/api/v1/projects/:projectId/members/:userId?` | Admin+ | Invite member, change role (Anti-BFLA), or remove & evict socket |
| `POST` / `PATCH` / `DELETE` | `/api/v1/projects/:projectId/lists/:listId?` | Member+ / Admin+ | Create, rename/reorder (LexoRank), or delete board lists |
| `POST` | `/api/v1/projects/:projectId/lists/:listId/tasks` | Member+ | Create task card (supports `Idempotency-Key`) |
| `GET` / `PATCH` / `DELETE` | `/api/v1/projects/:projectId/tasks/:taskId` | Viewer+ / Member+ | Fetch modal details, update (OCC `version`), or delete |
| `PATCH` | `/api/v1/projects/:projectId/tasks/:taskId/move` | Member+ | O(1) LexoRank move + Cross-Project Anti-IDOR + OCC + Activity |
| `POST` | `/api/v1/projects/:projectId/tasks/:taskId/assignees` | Member+ | Assign/unassign project member + emit real-time notification |
| `GET` / `POST` | `/api/v1/projects/:projectId/tasks/:taskId/comments` | Viewer+ / Member+ | Cursor-paginated comments + XSS sanitization + broadcast |
| `POST` / `GET` | `/api/v1/projects/:projectId/.../attachments` | Member+ / Viewer+ | Magic-bytes upload & authenticated attachment download |
| `GET` | `/api/v1/projects/:projectId/activities` | Viewer+ | Cursor-paginated project or task audit trail |
| `GET` / `PATCH` | `/api/v1/notifications` | Auth | Cursor-paginated notifications & mark read / read-all |

### Socket.io Events
- **Client → Server:** `join_project_room` (`{ projectId }`), `leave_project_room` (`{ projectId }`)
- **Server → Project Room (`project_${projectId}`):** `task_created`, `task_moved`, `task_updated`, `task_deleted`, `list_created`, `list_updated`, `list_deleted`, `comment_added`, `assignee_updated`, `attachment_added`, `analytics_updated`
- **Server → User Room (`user_${userId}`):** `notification_new`, `membership_revoked`

---

## Monorepo Structure

```text
CodeAlpha_ProjectManagementTool/
├── apps/
│   ├── api/                        # Express REST API v1 + Socket.io + Prisma + Redis/LRU
│   │   ├── prisma/
│   │   │   ├── schema.prisma               # Local SQLite dev schema
│   │   │   ├── schema.postgresql.prisma    # Production PostgreSQL schema
│   │   │   └── seed.ts                     # Demo workspace seeder
│   │   ├── src/
│   │   │   ├── config/             # env.ts (Zod), db.ts, cache.ts (Redis/LRU), logger.ts (Pino)
│   │   │   ├── middlewares/        # auth, rbac, rateLimit, validate, idempotency, errorHandler
│   │   │   ├── modules/            # auth, projects, members, lists, tasks, comments, attachments, activities, notifications
│   │   │   ├── realtime/           # socket.ts (JWT handshake, room guards, instant revocation)
│   │   │   ├── utils/              # crypto (Argon2id), uuid (UUIDv7), sanitize (Magic Bytes), boardCache, errors
│   │   │   ├── app.ts
│   │   │   └── server.ts
│   │   └── tests/                  # security-and-api.test.ts, socket-realtime.test.ts, load-benchmark.mjs
│   └── web/                        # Next.js 15 App Router + Tailwind CSS + @dnd-kit
│       └── src/
│           ├── app/                # /, /features, /b/[slug], /login, /register, /app, /app/projects/[projectId], sitemap.ts, robots.ts
│           ├── components/         # kanban/ (TaskCard, KanbanColumn, TaskDetailModal, MembersModal), auth/, seo/, ui/ (ThemeToggle)
│           └── lib/                # api.ts (in-memory JWT + auto-refresh), socket.ts
├── packages/
│   └── shared/                     # Shared TypeScript DTOs, Zod schemas, RBAC matrix, LexoRank engine + unit tests
├── docker-compose.yml              # PostgreSQL 16 + Redis 7 stack
└── package.json                    # npm workspaces orchestration
```

---

## Quick Start

### Prerequisites
- **Node.js `>= 22.0.0`** (Node.js 24 LTS recommended for native `crypto.argon2`)
- **npm `>= 10`**
- *(Optional for Production/Docker)* Docker & Docker Compose for PostgreSQL 16 + Redis 7

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/<your-username>/CodeAlpha_ProjectManagementTool.git
cd CodeAlpha_ProjectManagementTool
npm install
```

### 2. Configure Environment
Copy the example environment file (or use the preconfigured local SQLite defaults):
```bash
cp apps/api/.env.example apps/api/.env
```

<details>
<summary><strong>Key Environment Variables (<code>apps/api/.env</code>)</strong></summary>

| Variable | Default (Dev) | Description |
| :--- | :--- | :--- |
| `PORT` | `4000` | API & Socket.io server port |
| `DATABASE_URL` | `"file:./dev.db"` | SQLite path or PostgreSQL connection string |
| `REDIS_URL` | `""` | Optional Redis URL (auto-falls back to bounded in-memory LRU if empty) |
| `JWT_ACCESS_SECRET` | *(min 32 chars)* | Secret signing key for 15m Access JWTs |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS in production |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated strict CORS whitelist |
| `MAX_UPLOAD_BYTES` | `5242880` | Max attachment size (5 MB) |

</details>

### 3. Build Shared Package, Initialize Database & Seed Demo Data
```bash
npm run build:shared
npm run db:generate
npm run db:push
npm run db:seed
```

### 4. Start Backend & Frontend
```bash
# Terminal 1 — API & Socket.io (http://localhost:4000)
npm run dev:api

# Terminal 2 — Next.js Frontend (http://localhost:3000)
npm run dev:web
```

Or run optimized production builds:
```bash
npm run build
npm run start --workspace=@pmt/api
npm run start --workspace=@pmt/web
```

### 5. Demo Accounts (Ready After Seed)

| Role | Email | Password | Permissions |
| :--- | :--- | :--- | :--- |
| **Owner** | `alice@kanbanflow.dev` | `DemoPass@2026!` | Full project, member, column & task control |
| **Member** | `bob@kanbanflow.dev` | `DemoPass@2026!` | Create/move tasks, assignees, comments & uploads |
| **Viewer** | `claire@kanbanflow.dev` | `DemoPass@2026!` | Read-only board & attachment downloads |

> **Tip:** Open two browser windows logged in as `alice@kanbanflow.dev` and `bob@kanbanflow.dev` on the same project to watch cards drag-and-drop and comments sync in real time over WebSockets!

---

## Production Setup (PostgreSQL 16 + Redis 7)

1. Start PostgreSQL & Redis via Docker:
   ```bash
   docker compose up -d
   ```
2. Set `DATABASE_URL` and `REDIS_URL` in `apps/api/.env`, set `NODE_ENV=production`, `COOKIE_SECURE=true`, and a strong random 64-character `JWT_ACCESS_SECRET`.
3. Generate & push the PostgreSQL schema:
   ```bash
   npx prisma generate --schema=apps/api/prisma/schema.postgresql.prisma
   npx prisma db push --schema=apps/api/prisma/schema.postgresql.prisma
   ```

---

## Testing, Security Verification & Benchmarking

```bash
# Run all unit tests (LexoRank & RBAC) + API security & Socket.io real-time tests
npm test

# Strict TypeScript checks across all 3 workspaces
npm run typecheck

# Full production build verification
npm run build

# Run live HTTP latency & ETag 304 performance benchmark (while API server is running)
node apps/api/tests/load-benchmark.mjs
```

### Automated Test Coverage Highlights
- **8/8 Shared Unit Tests:** Base-62 LexoRank ordering invariants, rebalance signals, RBAC permission matrix, and Anti-BFLA guards.
- **7/7 Security, API & WebSocket Integration Tests:** Hardened security headers & `X-Robots-Tag: noindex`, strict Zod Mass Assignment blocking, Argon2id & Refresh Token Reuse Detection (family revocation), Account Lockout (`429`), Cross-Project Anti-IDOR move blocking (`404`), Viewer write denial (`403`), `ETag 304`, OCC `409 Conflict`, `Idempotency-Key` replay, XSS comment stripping, Magic-Bytes upload blocking on disguised SVG, unauthenticated Socket handshake rejection, unauthorized Socket room join blocking, live `task_moved` broadcast, and zero-trust `membership_revoked` eviction.

---

<div align="center">

Built with precision for **CodeAlpha Task 3** · MIT License

</div>
