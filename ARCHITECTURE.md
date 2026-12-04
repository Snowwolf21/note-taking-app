# System Architecture & Technical Design Document

**Project:** Inkwell — Smart Notes Workspace  
**Status:** Production-Ready Architecture  
**Author / Reviewer:** Senior Software Engineer  

---

## 1. Executive Summary

Inkwell is a modern, full-stack, local-first capable note-taking application designed for high-performance authoring, intelligent organization, and cross-platform publishing. Built on top of **Next.js 15 (App Router)**, **React 19**, **Prisma (with libSQL/SQLite)**, **Zustand**, and **TanStack React Query**, the platform balances rich client-side interactivity (Markdown/rich-text WYSIWYG, speech-to-text dictation, instant theme switching) with secure, resilient backend services (stateless JWT authentication with sliding activity tracking, edge request signing, Redis rate-limiting, and multi-version API negotiation).

This document details the architectural topology, component interactions, design choices, and engineering trade-offs made across the entire stack.

---

## 2. High-Level Architecture Topology

```mermaid
graph TD
    subgraph Client ["Client Tier (Browser)"]
        UI["UI Shell (React 19 / Next.js)"]
        StateZ["Zustand (Ephemeral UI State)"]
        StateQ["TanStack Query (Server State Cache)"]
        LocalS["Local/Draft Storage (Guest Mode)"]
        AudioAPI["Web Speech API (Dictation)"]
    end

    subgraph Edge ["Edge & Middleware Tier"]
        MW["Next.js Edge Middleware"]
        HMAC["Web Crypto HMAC-SHA256 Verification"]
        CSRF["Origin / Sec-Fetch-Site Validation"]
        Rewriter["API Version Negotiator (v1/v2)"]
    end

    subgraph AppServer ["Application Server (Next.js Node.js Runtime)"]
        AuthRoute["/api/auth (Login, Register, PIN Reset)"]
        NotesRoute["/api/v1 & /api/v2/notes (CRUD, Drafts, Archive)"]
        SocialRoute["/api/social (LinkedIn, X, FB, Threads)"]
        Logger["Structured JSON Logger (Correlation IDs)"]
        Limiter["Sliding-Window Rate Limiter (Redis / Memory)"]
    end

    subgraph Persistence ["Persistence & External Services"]
        Prisma["Prisma ORM 7.x (@prisma/adapter-libsql)"]
        SQLite["libSQL / SQLite Database"]
        RedisServer["Redis Cache / Rate Limiter"]
        SocialAPIs["Social APIs (LinkedIn, X, Meta)"]
    end

    UI --> StateZ
    UI --> StateQ
    UI --> LocalS
    UI --> AudioAPI

    StateQ -->|HTTP / JSON + JWT / Guest Cookie| MW
    MW --> CSRF
    MW --> HMAC
    MW --> Rewriter
    Rewriter --> AppServer

    AppServer --> Limiter
    Limiter --> RedisServer
    AppServer --> Logger
    AppServer --> Prisma
    Prisma --> SQLite
    SocialRoute --> SocialAPIs
```

---

## 3. Layered Architectural Breakdown

### 3.1 Client Tier (Presentation & Interaction)

The frontend is structured around a **Feature-Driven Architecture** combined with atomic UI components:

```
src/
├── app/                  # Next.js 15 App Router pages, layout, and global styles
├── components/           # Reusable presentational components (Sidebar, NoteList, NoteEditor)
│   ├── editor/           # Composed editor subcomponents (Toolbar, Header, Status, Banners)
│   └── ui/               # Design-system primitive components (Button, SearchInput, Toast)
├── features/             # Business domain workflows
│   ├── auth/             # Authentication modals, session validation, lifecycle hooks
│   └── notes/            # Workspace composition, note actions, navigation orchestration
├── hooks/                # Specialized headless hooks (useSpeechToText, useDialogFocus, useNotes)
├── store/                # Ephemeral global UI state (Zustand)
└── lib/                  # Shared utilities, formatting, and markdown tools
```

#### Dual-State Architecture (Server State vs. Client State)
- **TanStack React Query (`v5`)**: Manages all **server state** (notes list, note details, tags, creation/mutation, and cache invalidation). Provides automatic background refetching, optimistic updates, and query deduplication.
- **Zustand (`v5`)**: Handles pure **client/ephemeral state** (active view filter, selected tag, zen/distraction-free mode, mobile drawer state, active modal dialogs).

#### Dual-Mode Note Editor
- **Rich Text & Markdown Engine**: TipTap edits rich text and stores Markdown. `src/lib/editor-extensions.ts` defines the supported syntax; HTML in a note is treated as text. `src/lib/markdown-plain-text.ts` produces the plain text used for snippets, `.txt` export and social posts.
- **Resilient Auto-Save & Recovery**: `src/lib/autosave.ts` debounces saves and runs one at a time. Each edit is also backed up to local storage (`src/lib/draft-storage.ts`) until the server accepts it. The URL is the only source of truth for the open note, view, tag and search (`src/lib/note-url.ts`).
- **Speech-to-Text Dictation**: Uses native browser Web Speech API (`src/hooks/useSpeechToText.ts`) to insert dictation directly into cursor positions in both rich-text and textarea modes.

---

### 3.2 Edge & Middleware Tier (Security & Routing)

Located in [`src/middleware.ts`](file:///Users/snowwolf/Desktop/Projects/note-taking-app/src/middleware.ts), running on the Edge runtime:

1. **Correlation IDs**: Generates or forwards a unique `x-request-id` header for all requests, ensuring full end-to-end distributed tracing between client requests, edge operations, and server logs.
2. **CSRF & Origin Hardening**: Validates `Sec-Fetch-Site` and `Origin`/`Referer` headers for mutating operations (`POST`, `PUT`, `PATCH`, `DELETE`).
3. **HMAC-SHA256 Request Signing**: Any external API caller or non-browser client making mutating calls against note routes must supply a cryptographic `x-signature` header verified via Web Crypto (`crypto.subtle`). Legitimate same-origin browser sessions holding verified session cookies bypass HMAC.
4. **Transparent Content-Negotiation & API Version Rewriting**:
   - Unversioned `/api/notes` routes automatically negotiate versions based on `Accept-Version: 1` or `Accept: application/json; version=1`.
   - Defaults to `v2` via internal URL rewriting (`/api/v2/notes`).
   - If `v1` is requested, automatically rewrites to `/api/v1/notes` and injects RFC-standard `Deprecation`, `Sunset`, and `Warning` HTTP response headers.

---

### 3.3 Application Server & API Tier

Built using Next.js Route Handlers (`src/app/api/`):

- **Stateless Authentication with Sliding Activity**:
  - Issues signed JWT tokens using `jose` (HS256) inside HTTP-only, `SameSite=Lax`, `Secure` cookies.
  - Backed by an `AuthSession` database record that tracks `lastActivityAt`. This allows the application to enforce a 15-minute inactivity timeout, a 7-day absolute limit, and instant session revocation without storing state in server memory.
  - The access token lives 15 minutes. When it has expired, `getCurrentUser()` renews the session from the rotating refresh token, so active users stay signed in. Requests that arrive together are safe: one rotates the token and sets cookies; the others are served for up to 30 seconds without receiving credentials. A used token presented later revokes the whole token family.
- **Dual-Tenant Ownership Model (User vs. Guest)**:
  - Authenticated notes are tied to a `User.id` foreign key.
  - Guest users are assigned an opaque cryptographic guest UUID stored in a `guest_token` cookie. Notes created in guest mode store `guestId`, strictly isolating guest notes between sessions. Upon account registration, guest notes are migrated seamlessly to the newly created user account.
- **Distributed Rate Limiting**:
  - Implemented in [`src/lib/rate-limit.ts`](file:///Users/snowwolf/Desktop/Projects/note-taking-app/src/lib/rate-limit.ts) using Redis sliding-window logs.
  - Gracefully falls back to an in-memory sliding-window bucket if Redis is unavailable or unconfigured, preventing infrastructure failures from bringing down the application.
- **Multi-Platform Social Publishing**:
  - Connects and publishes notes to LinkedIn, Facebook Pages, X (Twitter), and Threads.
  - Stores encrypted tokens (`accessTokenEncrypted`) using AES-256-GCM.
  - Implements idempotent publishing via unique `requestId` records to prevent duplicate social posts.

---

### 3.4 Data & Persistence Tier

- **Prisma ORM (`v7.x`) with libSQL adapter**:
  - Schema defined in [`prisma/schema.prisma`](file:///Users/snowwolf/Desktop/Projects/note-taking-app/prisma/schema.prisma).
  - Uses `@prisma/adapter-libsql` and `@libsql/client` targeting SQLite for development and embedded deployments, with native drop-in migration to Turso / distributed libSQL for production.
- **Database Indexing Strategy**:
  - Indexed by `[userId, createdAt]` on notes and posts for sub-millisecond sorted listing.
  - Indexed on `[guestId]` for fast guest note retrieval.
  - Unique compound index on `[userId, provider, externalId]` for social accounts.

---

## 4. Key Architectural Decisions & Rationale

| # | Architectural Decision | Alternatives Considered | Rationale for Choice |
|---|------------------------|-------------------------|----------------------|
| **1** | **Next.js Full-Stack Monolith (App Router)** | Separate React SPA (Vite) + Express/Fastify API | Eliminates code duplication, allows shared TypeScript types between frontend and API routes, simplifies deployment to a single artifact/container, and enables Edge middleware for request correlation and security filtering. |
| **2** | **Prisma with libSQL / SQLite Adapter** | PostgreSQL with Node-PG; MongoDB | SQLite/libSQL requires zero external infrastructure for local development and edge deployments. With libSQL, the application can run in embedded mode or seamlessly transition to distributed Turso edge databases without changing query logic. |
| **3** | **Zustand + TanStack Query Dual State** | Redux Toolkit; Zustand for everything; Context API | Zustand provides lightweight, zero-boilerplate management for transient UI state (filters, dialogs, zen mode). TanStack Query specializes in asynchronous server state, automated caching, deduplication, and optimistic updates. Combining them avoids polluting global stores with API response logic. |
| **4** | **Tailwind CSS v4 with CSS Custom Properties** | Styled Components; Emotion; Vanilla CSS | Tailwind v4 enables instant, zero-JS runtime theme and typography switching (Dark, Light, Sepia, Slate; Sans, Serif, Monospace) by updating CSS variables on `<html>` or `<body>`, preventing re-render waterfalls. |
| **5** | **Stateless JWT + DB Session Hybrid Auth** | Pure stateless JWT; Redis sessions; NextAuth.js | Pure JWTs cannot be revoked before expiration. Pure DB/Redis sessions require a database lookup on every static page or asset request. Our hybrid approach signs lightweight JWTs for edge identity verification while validating `AuthSession.lastActivityAt` on API mutations, giving both speed and revokability. |
| **6** | **Edge Middleware API Versioning & HMAC Validation** | API Gateway (Kong/AWS); in-route middleware | Performing version rewrites and HMAC signature verification at the edge filters out malicious or malformed requests before they hit the Node.js runtime, saving CPU cycles and server memory. |

---

## 5. Architectural Trade-offs & Limitations

Every architectural design involves trade-offs. The following are deliberate trade-offs made in Inkwell:

### 5.1 SQLite / libSQL vs. Heavy Relational Engines (PostgreSQL / MySQL)
- **Trade-off:** Chose SQLite/libSQL over PostgreSQL.
- **Benefits:** Minimal operational overhead, instant test execution, single-file backups, embedded performance, and low deployment cost.
- **Drawbacks:** SQLite enforces table-level write locks. Under extremely high concurrent write throughput (thousands of writes per second), write contention can become a bottleneck unless migrated to distributed libSQL (Turso) or PostgreSQL.

### 5.2 Next.js Fullstack Monolith vs. Microservices / Decoupled Backend
- **Trade-off:** Unified Next.js codebase instead of decoupled services.
- **Benefits:** Extreme developer velocity, shared TypeScript contracts, zero CORS configuration needed for web clients, and unified CI/CD pipelines.
- **Drawbacks:** Backend API scaling is coupled with frontend SSR scaling. Intensive background jobs (e.g. video processing or mass social distribution) could compete for CPU/memory with user-facing web requests if not offloaded to asynchronous queues.

### 5.3 TanStack Query + Zustand vs. Single Global Store (Redux)
- **Trade-off:** Two distinct state management paradigms.
- **Benefits:** Clear separation of concerns. Server data is treated as a remote cache with TTLs and invalidation, while UI state is localized and lightweight.
- **Drawbacks:** Developers must consciously decide where state belongs (e.g., is a draft note "server state" or "client UI state"?). In this architecture, active edits live in local draft storage/Zustand before syncing to TanStack Query mutations.

### 5.4 Edge-Terminated HMAC & Versioning
- **Trade-off:** Implementing API routing logic in `src/middleware.ts`.
- **Benefits:** Centralized security audit boundary and transparent versioning without breaking existing API consumers.
- **Drawbacks:** Edge runtime has a constrained API subset (e.g. no native Node.js `fs` or native C bindings). Cryptographic functions must use the standard Web Crypto API.

---

## 6. Security Architecture

```mermaid
sequenceDiagram
    autonumber
    actor User as Browser / API Client
    participant MW as Edge Middleware
    participant RL as Redis Rate Limiter
    participant API as API Route Handler
    participant DB as SQLite / libSQL

    User->>MW: Mutating Request (POST /api/v2/notes)
    MW->>MW: Check Origin & Sec-Fetch-Site (CSRF Defense)
    alt Cross-Origin Request & No Valid API Key
        MW-->>User: 403 Forbidden (Cross-origin rejected)
    end
    alt External API Client (No Session Cookie)
        MW->>MW: Verify HMAC-SHA256 (x-signature)
        alt Invalid Signature
            MW-->>User: 401 Unauthorized (Invalid signature)
        end
    end
    MW->>RL: Check IP Sliding-Window Quota
    alt Quota Exceeded
        RL-->>User: 429 Too Many Requests (Retry-After)
    end
    MW->>API: Forward with x-request-id & Rewritten URL
    API->>DB: Query Session & Note Ownership
    DB-->>API: Verified User/Guest Record
    API->>DB: Execute Mutation within Transaction
    API-->>User: 200 OK / 201 Created (JSON Response)
```

1. **Authentication & Password Protection**:
   - Passwords hashed with `bcryptjs` using 10 adaptive salt rounds.
   - 6-digit password reset tokens expire in 15 minutes, with single-use invalidation.
2. **Social Credentials Isolation**:
   - OAuth access and refresh tokens for social platforms (LinkedIn, X, etc.) are encrypted before being persisted in the database using symmetric AES-256-GCM.
3. **Data Sanitization & Injection Defense**:
   - Markdown rendering is sanitized using `rehype-sanitize` to eliminate XSS vectors from untrusted HTML.
   - All database queries run through Prisma's parameterized queries, immune to SQL injection.

---

## 7. Scalability & Evolution Roadmap

1. **Database Migration Path**: The current libSQL abstraction layer allows zero-downtime scaling to **Turso Cloud** (edge SQLite replication) or **PostgreSQL** by updating the Prisma datasource provider.
2. **Background Job Queuing**: For high-volume social publishing and speech processing, introducing a Redis-backed queue (such as BullMQ) will decouple long-running third-party API calls from HTTP request lifecycles.
3. **Full-Text Search Scaling**: Current search executes indexed SQLite queries with token filtering. For millions of notes, upgrading to SQLite FTS5 (Full-Text Search 5) extension or Meilisearch will deliver typo-tolerant, instant indexing.
