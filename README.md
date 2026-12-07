# Inkwell — Smart Notes Workspace

A full-stack note-taking web application built with **Next.js 15**, **React 19**, and **Prisma with a libSQL/SQLite adapter**. The project demonstrates authentication, responsive UI, and full-stack application architecture.

---

## 📸 Features

- ✅ Public landing page with guest, sign-in, and account creation paths
- ✅ Create, read, update, and delete notes
- ✅ Notes save automatically as you type, with local recovery when a save fails
- ✅ Archive / restore notes
- ✅ Trash: deleted notes can be restored for 30 days
- ✅ Filter notes by tag and view (All / Archived / Drafts / Trash)
- ✅ Real-time full-text search (title, content, tags)
- ✅ 4 colour themes: Dark, Light, Sepia, Slate
- ✅ 3 font themes: Sans-serif, Serif, Monospace
- ✅ Rich-text editing (TipTap) stored as Markdown, with a preview mode
- ✅ User authentication: Register, Login, Logout
- ✅ Forgot password / Reset password flow (secure 6-digit PIN)
- ✅ Email verification with a 6-digit code, and an email to the owner whenever their password changes
- ✅ Multi-destination social publishing to Facebook Pages, X, LinkedIn, and Threads (requires per-provider access and app credentials)
- ✅ Guest mode with demo notes (no sign-in required)
- ✅ Fully responsive: Mobile, Tablet, Desktop
- ✅ Keyboard shortcuts and visible focus indicators, with keyboard support for primary workflows

---

## 🧰 Tech Stack

### Frontend

| Technology | Version | Why This Choice |
|------------|---------|----------------|
| **Next.js** | 15.5.x | App Router, React Server Components, and built-in API routes provide the full-stack application framework without a separate Express server. |
| **React** | 19 | Latest stable version with concurrent rendering improvements. |
| **TypeScript** | 5.7 | Catches type errors at compile time, enforces API contracts between components, and makes refactoring safe. Every prop, hook return, and API response shape is typed. |
| **Tailwind CSS** | 4.0 | Utility-first CSS with CSS custom property (variable) theming. Tailwind v4's new syntax (`bg-(--primary)`) enables clean runtime theme switching without any JavaScript. |
| **Zustand** | 5.0 | Lightweight global state management. Chosen over Redux because the app's state (auth user, selected note, active filters, modal states) is simple enough that Redux's boilerplate adds noise without benefit. |
| **TanStack Query** | 5.0 | Server state management for API data fetching, caching, and mutation. Handles re-fetching, loading states, and cache invalidation after mutations (create/update/delete). |
| **Lucide React** | 0.468 | Consistent, tree-shakeable SVG icon library. Only imported icons appear in the bundle. |
| **jose** | 5.9 | Web-standard JWT signing and verification. Runs in both Node.js and Edge Runtime — unlike `jsonwebtoken` which is Node.js-only. |
| **bcryptjs** | 2.4 | Password hashing with adaptive cost factor (10 rounds). Pure JavaScript — no native bindings required, making deployment simpler. |

### Backend

| Technology | Why This Choice |
|------------|----------------|
| **Next.js API Routes** | Co-located with the frontend — no separate backend service to run, deploy, or maintain. Each route file exports HTTP method handlers (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`). |
| **Prisma + libSQL** | Prisma Client with the libSQL adapter persists notes, drafts, users, and password-reset tokens in SQLite-compatible local or hosted databases. |

---

## 🏛️ Architecture & Logic

### Project Structure

```
src/
├── app/
│   ├── page.tsx              # App entry point — composes landing and workspace
│   ├── globals.css           # CSS custom properties for all themes
│   └── api/
│       ├── auth/session/     # Sign in, sign out, current user, refresh, activity
│       ├── auth/oauth/       # Google and LinkedIn sign-in
│       ├── account/          # Registration, settings, password change and reset
│       ├── v2/notes/         # The notes API (served at /api/notes)
│       ├── integrations/linkedin/callback/ # LinkedIn's registered OAuth redirect URL
│       └── social/               # Multi-provider account connections and publishing
├── server/
│   ├── notes/                # Note handlers shared by the notes API
│   └── auth/                 # Account helpers shared by the auth routes
├── components/
│   ├── Sidebar.tsx           # Left nav: views, tags, user profile
│   ├── NoteList.tsx          # Middle column: note cards with actions
│   ├── NoteEditor.tsx        # Right panel: title, tags, content editor
│   ├── AuthModal.tsx         # Login / Register / Change Password modal
│   ├── ForgotPasswordModal.tsx
│   ├── SettingsModal.tsx     # Theme switcher
│   ├── ConfirmModal.tsx      # Delete confirmation dialog
├── features/
│   ├── auth/                 # Auth/session hooks and shared dialogs
│   └── notes/                # Note navigation/actions and workspace composition
├── hooks/
│   └── useNotes.ts           # TanStack Query: fetch, create, update, delete, archive
├── lib/
│   ├── auth.ts               # JWT signing, bcrypt, cookie helpers
│   ├── db.ts                 # File-based DB adapter (Prisma-compatible API)
│   └── rate-limit.ts         # Shared Redis-backed IP-based rate limiter
└── store/
    └── useAppStore.ts        # Zustand global state
```

The root route composes the landing page, workspace shell, feature hooks, and shared dialogs. Authentication restoration and idle expiry live under `features/auth`; note navigation and mutations live under `features/notes`. `/api/notes` serves v2. The v1 API reached its announced end of life on 2026-08-24: `/api/v1/*` and requests for `Accept-Version: 1` get `410 Gone`. V2 adds response metadata only; it does not invent fields that are absent from the database. A note list carries an 80-character `preview` instead of the full text, which `GET /api/notes/:id` returns. Another owner's note is answered exactly like a missing one (`404`).

### Account and session API

| Request | Purpose |
|---|---|
| `GET /api/auth/session` | The signed-in user, or `{ user: null, sessionExpired }` |
| `POST /api/auth/session` | Sign in with `{ email, password }` |
| `DELETE /api/auth/session` | Sign out |
| `POST /api/auth/session/refresh` | Rotate the refresh token |
| `POST /api/auth/session/activity` | Record activity for the 15-minute idle limit |
| `POST /api/account` | Create an account (`409` if the email is taken) |
| `PATCH /api/account/settings` | Save `colorTheme` and/or `fontTheme` |
| `PUT /api/account/password` | Change the password with `{ currentPassword, newPassword }` |
| `POST /api/account/password-reset` | Email a 6-digit reset code |
| `POST /api/account/password-reset/confirm` | Set a new password with `{ email, code, newPassword }` |
| `POST /api/account/email-verification` | Email the signed-in user a new 6-digit verification code |
| `POST /api/account/email-verification/confirm` | Verify the signed-in user's email with `{ code }` |

Every `POST`, `PUT`, `PATCH` and `DELETE` under `/api` is refused with `403` when it comes from another site. If the session cannot be checked (for example, the database is down), routes answer `503` with `Retry-After` instead of treating the user as signed out. `GET /api/health` checks the database (a query) and the rate-limit store (a Redis `PING`) on every call. It answers `200 { status: "ok" }`; `200 { status: "impaired" }` when Redis does not answer, or is missing in production (the site works, but rate limits are counted per instance); and `503 { status: "degraded" }` when the database does not answer. With `Authorization: Bearer $HEALTH_CHECK_TOKEN` it adds which service failed, memory and response time. What to do about each: [RUNBOOK.md](RUNBOOK.md).

---

### Notes and drafts

Notes are stored per owner. Signed-in notes reference a user row; guest notes use a separate opaque guest-session ID, so they do not violate the user foreign key or appear to other guest sessions. Drafts use the same note record with `isDraft=true`, so saving a draft and publishing it later never creates duplicate notes. The editor autosaves: edits never change a note's archived or draft status, and a note may have no title. New notes are never drafts; existing drafts stay in the Drafts view, where **Move to notes** converts them. A failed save is shown in the editor and kept in local storage for recovery.

The schema changes are in `prisma/migrations/20261007105000_add_note_drafts/migration.sql` and `prisma/migrations/20261007192000_add_guest_note_ownership/migration.sql`. Apply both migrations to the configured database before deploying code that uses drafts and guest ownership.

### Trash

Deleting a note sets `deletedAt` (migration `20261203140000_add_note_trash`; apply it before deploying). A note in the trash is read-only, cannot be published, and is left out of every other list, search and count.

- `DELETE /api/notes/:id` moves a note to the trash. Repeating it changes nothing.
- `PATCH /api/notes/:id` with `{ "restore": true }` brings it back with its archived or draft status and edit date.
- `DELETE /api/notes/:id?permanent=true` deletes a note that is already in the trash for good.
- `GET /api/notes?view=trash` lists the trash.

Notes are deleted forever after 30 days (`TRASH_RETENTION_DAYS` in `src/lib/trash.ts`). There is no scheduler: expired notes are removed the next time their owner loads a note list.

### Social publishing

The editor lets a signed-in user select one or more connected destinations, or **Select all** currently eligible destinations. The supported providers are Facebook Pages (not personal profiles), X, LinkedIn member profiles, and Threads profiles. Each destination receives an independent publish attempt and result; a failure on one provider does not undo posts that succeeded elsewhere. Pending edits are saved first, and Markdown is converted to plain text. Publishing does not alter the note.

Before enabling a provider, create its developer app, configure its server-side credentials, register the callback URL, and obtain any required platform product access or App Review approval. All callback URLs use `{APP_URL}/api/social/{provider}/callback`, except LinkedIn, which keeps its existing `LINKEDIN_REDIRECT_URI` callback. Use a six-digit active LinkedIn REST API version and supported Facebook/Threads Graph API versions. X posting is pay-per-use. Facebook connects eligible Pages and requires Page publishing permissions; personal Facebook profiles are not supported.

All provider access tokens are encrypted at rest with AES-256-GCM and never sent to the browser. OAuth uses one-time user-bound state; X additionally uses PKCE. Social publishing requires a same-origin request and is rate-limited. Each destination's attempt is tracked independently; unknown outcomes are not automatically retried to avoid duplicate posts.

Apply `prisma/migrations/20261007193500_add_social_destinations/migration.sql` after the existing migrations. It preserves existing LinkedIn connections by importing them as LinkedIn member destinations.

### Social sign-in

Visitors can create an Inkwell account or sign in with Google or LinkedIn. Register `{APP_URL}/api/auth/oauth/google/callback` and `{APP_URL}/api/auth/oauth/linkedin/callback` with the respective provider apps, then configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and/or the existing `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`. LinkedIn sign-in requires the OpenID Connect `openid`, `profile`, and `email` scopes. Provider identities are stored independently from social publishing accounts. The app only accepts provider profiles with verified email addresses; a verified email matching an existing account is linked to that account. OAuth state is checked on callback, Google uses PKCE, and provider credentials remain server-side.

Apply `prisma/migrations/20261008105000_add_oauth_identities/migration.sql` to add provider identity records before enabling social sign-in.

### State Management Design

The app has two distinct kinds of state, each managed separately:

#### 1. Global UI State → Zustand (`useAppStore`)

The open note, view, tag and search live in the URL (`src/lib/note-url.ts`), never in the store. Zustand holds the remaining UI-only state:

- `user` — authenticated user object (`null` for guests)
- Modal open/close flags (`isSettingsOpen`, `authModal`, etc.)

**Why Zustand over React Context API?**
React Context re-renders every consumer on any state change. Zustand subscriptions are granular — a component reading only `isZenMode` only re-renders when that specific slice changes. This is critical for performance in a note editor where typing must not trigger unrelated re-renders.

#### 2. Server State → TanStack Query (`useNotes`)

Data that lives on the server and needs fetching, caching, and synchronisation:

- Notes list (fetched from `/api/notes`)
- Cache invalidated after every mutation (create, save, delete, archive)
- Keeps UI in sync without manual `setState` calls

**Why TanStack Query over plain `useEffect` + `fetch`?**
- Automatic background re-fetching when the window regains focus
- Loading and error states built-in
- Cache invalidation after mutations in one line
- Request deduplication — multiple components requesting the same data make only one network request

---

### Mobile Navigation Logic

On screens under `768px`, the app operates as a **single-panel view** — only one panel is visible at a time:

```
Default view     → NoteList (full screen)
Tap a note card  → NoteEditor (full screen)
Tap "← Notes"   → Back to NoteList
```

**How it's implemented:**

```tsx
// NoteList — hidden when a note is selected or new note mode is active
className={selectedNoteId !== null || isNewNoteMode ? 'hidden md:flex' : 'flex'}

// NoteEditor wrapper — shown only when a note is active
className={selectedNoteId !== null || isNewNoteMode ? 'flex' : 'hidden md:flex'}
```

The two panels mirror each other's visibility condition exactly. `onBackMobile` resets both `selectedNoteId` and `isNewNoteMode` to `null`/`false`, which triggers NoteList to become visible again.

---

### Authentication Flow

```
Register → hashPassword (bcrypt, 10 rounds)
         → db.user.create (email not yet verified)
         → email a 6-digit verification code (30 minutes)
         → signToken (HS256 JWT, 1-day expiry)
         → setAuthCookie (httpOnly, sameSite: lax, secure in production)

Login    → db.user.findUnique (by email)
         → verifyPassword (bcrypt.compare)
         → signToken → setAuthCookie

Request  → cookies().get('auth_token')
         → jwtVerify (jose)
         → if expired: rotate refresh_token and set new cookies (15-minute idle and 7-day limits apply)
         → db.user.findUnique (confirm user still exists)
         → return UserSession to API route handler
```

**Security decisions explained:**

| Decision | Reason |
|----------|--------|
| `httpOnly` cookie for JWT | Token is never accessible to JavaScript. XSS attacks cannot steal it. |
| `sameSite: lax` | Blocks cross-site form POST requests from other origins (CSRF protection). |
| Generic login error message | `"Invalid email or password"` whether email or password is wrong — prevents email enumeration attacks. |
| `randomInt` from Node `crypto` | Cryptographically secure random reset PINs — not predictable like `Math.random()`. |
| 10-minute reset PIN expiry | Short window limits brute-force attack surface on password reset codes. |
| Rate limiting (10 req/min per IP) | Auth endpoints are rate-limited via `lib/rate-limit.ts`. Applies to login, register, forgot-password, reset-password and email verification. The client IP comes from `X-Forwarded-For` only when `TRUSTED_PROXY_HOPS` is set; otherwise every client shares one limit. |
| Per-email limits | Whatever IPs the requests come from: 10 wrong passwords per email per 15 minutes pause sign-in to it, 3 reset codes per email per 15 minutes, 5 guesses per reset or verification code. |
| Password rule | At least 8 characters and at most 72 bytes, since bcrypt ignores anything after 72 bytes. The same rule is checked in the forms and by the API. |
| Email verification | A Google or LinkedIn sign-in for an email whose account was never verified takes that account over: its password is replaced, every session ends and the address is told. A verified account is linked as is. Completing a password reset also verifies the email. |
| Password change notices | The owner is emailed when their password is changed, reset, or replaced by a Google/LinkedIn sign-in. |

---

### Guest Mode

Users who don't sign in receive a guest session:

1. On first visit, a `guest_xxx` cookie ID is generated server-side using `Date.now()` + a random suffix
2. Demo notes are seeded into the database under that guest ID
3. All read operations work normally
4. All write operations (create, save, archive, delete) are blocked client-side — the Sign In modal appears instead

Guest IDs are stored in an `httpOnly` cookie with a 30-day expiry, so the same demo notes reappear on return visits.

---

## ⌨️ Keyboard Navigation

The app is fully operable without a mouse. Every interactive element has a visible focus ring and proper ARIA attributes.

### Global Shortcuts

| Shortcut | Action |
|----------|--------|
| `Cmd + N` / `Ctrl + N` | Create a new note |
| `Cmd + S` / `Ctrl + S` | Save the current note |
| `/` | Jump focus to the search input |

### Note List Navigation

| Key | Action |
|-----|--------|
| `↑` Arrow Up | Select the previous note in the list |
| `↓` Arrow Down | Select the next note in the list |
| `Tab` | Move between interactive elements |
| `Enter` / `Space` | Open the focused note in the editor |

**How arrow key navigation works:**

The note list container has `tabIndex={0}` to receive keyboard focus. An `onKeyDown` handler intercepts `ArrowUp` and `ArrowDown` and calls `onSelectNote` with the adjacent note's ID, preventing the browser's default scroll behaviour.

```tsx
const handleListKeyDown = (e: React.KeyboardEvent) => {
  const currentIndex = notes.findIndex((n) => n.id === selectedNoteId);
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    onSelectNote(notes[(currentIndex + 1) % notes.length].id);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    onSelectNote(notes[(currentIndex - 1 + notes.length) % notes.length].id);
  }
};
```

The modulo (`%`) wrapping means pressing `↓` on the last note wraps back to the first, and `↑` on the first note wraps to the last.

### Note Editor

| Key | Action |
|-----|--------|
| `Tab` | Move between Title → Tags → Content → Add Tag button |
| `Enter` (in tag input) | Add the typed tag |
| `,` (in tag input) | Also adds the typed tag (comma-separated workflow) |

### Tag Filter Pills

| Key | Action |
|-----|--------|
| `Tab` | Move between tag pills |
| `Enter` / `Space` | Apply the focused tag as a filter |

### Modals

| Key | Action |
|-----|--------|
| `Escape` | Close the open modal |
| `Tab` | Cycle through form fields |
| `Enter` | Submit the focused form |

**Why keyboard navigation is non-negotiable:**
WCAG 2.1 Level AA requires full keyboard operability for all functionality. Screen reader users, power users who prefer the keyboard, and developers all navigate primarily without a mouse. Building this from the start — rather than retrofitting — demonstrates professional-grade accessibility thinking.

---

## 🚀 Getting Started

### Prerequisites

- Node.js 24 (the database scripts run TypeScript directly; CI and Vercel use Node 24)
- npm 9+

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/your-username/note-taking-app.git
cd note-taking-app

# 2. Install dependencies
npm install

# 3. Copy the settings template and fill in at least JWT_SECRET and API_SIGNING_SECRET
cp .env.example .env.local

# 4. Create or update the database (prisma/dev.db unless DATABASE_URL says otherwise), then start the app
npm run db:migrate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

The app starts in guest mode and seeds demo notes automatically on first load. `npm run db:migrate` applies the checked-in migrations to any libSQL database, a local file or a hosted Turso one, and records them where `prisma migrate` expects them.

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `JWT_SECRET` | ✅ Yes | Min 32-character random string for signing JWT tokens. **Never commit this to version control.** |
| `DATABASE_URL` | Optional locally; required for a remote database | SQLite file URL or libSQL/Turso connection URL. When omitted, the app uses `prisma/dev.db`. |
| `DATABASE_AUTH_TOKEN` | Required for authenticated remote libSQL/Turso databases | Authentication token for the configured database. |
| `REDIS_URL` | ✅ Yes in production, for rate limits on sign-in, notes and publishing | Redis connection URL for the shared, atomic rate limiter (for example, `redis://localhost:6379`). Required for production deploys (the settings check refuses one without it); use a `rediss://` (TLS) address. Without it, or when Redis cannot be reached, each server instance counts on its own and the app logs an error. |
| `EMAIL_DAILY_BUDGET` | Optional (default 300) | Most emails the app sends in a day, all kinds together; set it below your Resend plan's daily limit. Each address also receives at most 5 a day, and one network address can make at most 20 requests that send email a day. Password-change notices are never held back. |
| `APP_URL` | Required for social publishing | Canonical app origin (for example, `https://notes.example.com`). |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional; required for Google sign-in | Google OAuth web application credentials; callback: `${APP_URL}/api/auth/oauth/google/callback`. |
| `LINKEDIN_CLIENT_ID` | Required for LinkedIn | LinkedIn developer app client ID. |
| `LINKEDIN_CLIENT_SECRET` | Required for LinkedIn | LinkedIn developer app secret; server-side only. |
| `LINKEDIN_REDIRECT_URI` | Required for LinkedIn | Exact registered callback URL: `${APP_URL}/api/integrations/linkedin/callback`. |
| `LINKEDIN_VERSION` | Required for publishing | Active six-digit LinkedIn REST API version. |
| `SOCIAL_TOKEN_ENCRYPTION_KEY` | Required for social publishing | 32-byte (64 hex character) key for encrypting provider access tokens. Back it up securely; changing it makes stored tokens unreadable. |
| `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET` | Required for Facebook Pages | Meta developer app credentials. |
| `FACEBOOK_GRAPH_VERSION` | Required for Facebook Pages | Supported Graph API version in `vNN.N` format. |
| `X_CLIENT_ID` | Required for X | X OAuth 2.0 client ID with user-context `tweet.write` access. |
| `X_CLIENT_SECRET` | Optional for public PKCE clients | X OAuth client secret, if the registered app is confidential. |
| `THREADS_APP_ID` / `THREADS_APP_SECRET` | Required for Threads | Meta Threads app credentials. |
| `THREADS_GRAPH_VERSION` | Required for Threads | Supported Threads Graph API version in `vNN.N` format. |
| `BACKUP_DIR` | Optional | Where `npm run db:backup` writes backups. Defaults to `./backups` (git-ignored); use another disk in production. |
| `BACKUP_KEEP` | Optional | How many backups to keep. Defaults to 14. |
| `HEALTH_CHECK_TOKEN` | Optional | Bearer token that unlocks the detailed `/api/health` report for monitoring. Without it, the endpoint only reports `{ status }`. |
| `NEXT_PUBLIC_SENTRY_DSN` | Recommended in production | Turns on error tracking: browser crashes, errors caught by the error boundaries, unhandled server errors, and everything logged with `logger.error`. Without it nothing is sent. |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | With the DSN | Build-time only: upload source maps to Sentry, then delete the browser's copies so the site never serves them. |
| `TRUSTED_PROXY_HOPS` | Required in production | How many proxies in front of the app append to `X-Forwarded-For` (1 for a single reverse proxy or most hosts, 2 for a CDN in front of a load balancer). Without it, every client shares one rate limit. The app must not be reachable without going through them. |

---

## 📁 Data Storage

Prisma persists users, notes, drafts, password reset tokens, LinkedIn connections, and publish-attempt records in the SQLite/libSQL database configured by `DATABASE_URL`. When it is unset, local development uses `prisma/dev.db`. Apply the checked-in Prisma migrations before starting the application, including the note-draft and LinkedIn migrations.

### Backups

For a SQLite file database (`DATABASE_URL=file:...`, or the default `prisma/dev.db`):

| Command | What it does |
|---|---|
| `npm run db:backup` | Copies the database into `BACKUP_DIR` while the app keeps running, checks the copy, writes a manifest (checksum, rows per table, applied migrations) and keeps the newest `BACKUP_KEEP` backups. |
| `npm run db:export` | Copies a hosted Turso database (`DATABASE_URL`, read-only token in `DATABASE_AUTH_TOKEN`) into `BACKUP_DIR` as the same kind of backup, from one consistent read. The nightly **Production backup** workflow runs it, then the restore drill, then encrypts and stores the copy off-site. |
| `npm run db:restore-drill` | Restores the newest backup into a scratch folder, checks it against its manifest and reads it with the app's database client. Fails loudly if anything is off. Touches nothing else. |
| `npm run db:restore -- latest --yes` | Replaces the database with the newest backup (or name a backup file). Stop the app first. The replaced database is kept as `<db>.before-restore-<time>`. |

Schedule the backup and the restore test where the app runs, for example nightly with cron:

```
0 3 * * * cd /srv/inkwell && npm run db:backup && npm run db:restore-drill && npm run db:cleanup
```

Point `BACKUP_DIR` at another disk or synced storage: a backup on the same disk does not survive losing it. CI backs up and restores a freshly migrated database on every run. Production (Turso) has two independent backups: Turso's point-in-time recovery, and a nightly encrypted copy in a bucket with another provider (`.github/workflows/backup.yml`). Setting them up, restoring from either, and the restore practice: [RUNBOOK.md → Production backups](RUNBOOK.md#production-backups).

### Cleanup

`npm run db:cleanup` removes rows nobody can use any more: refresh tokens and reset codes past their expiry, sessions past the 15-minute idle or 7-day absolute limit, and the notes of guests whose 30-day guest cookie has expired (their first note is over 31 days old). Account notes are never touched. Add `-- --dry-run` to see the counts without deleting anything.

---

## 🚢 Deployment

When something breaks in production, start at [RUNBOOK.md](RUNBOOK.md): site down, bad deploy, database restore, Redis down, a leaked secret, provider outages and error spikes, step by step.

The app is hosted on Vercel, connected to this GitHub repository: each push to `main` deploys production, and each other branch or pull request gets a preview deployment with its own address.

### What protects a deploy

| Step | Where | What it stops |
|---|---|---|
| CI (`.github/workflows/ci.yml`) | Every push and pull request | Installs strictly with `npm ci` (a stale lockfile or a dependency conflict fails here, not on Vercel), then typecheck, lint, unit tests, a backup and restore drill, the production build, and the browser tests against that build. |
| Settings check (`npm run prebuild`) | Before every Vercel build | Stops a deploy that is missing a setting and lists what to add. It reads only Vercel's settings, never a local `.env.local`. |
| Migrations | Before every **production** build | Brings the database up to date before the new code goes live. Preview builds never touch the database. |
| Branch protection (`npm run repo:protect`) | Every merge to `main` | `main` accepts changes only through a pull request whose CI passed, from everyone including the owner, and refuses force pushes. The **Repo guard** workflow (`npm run repo:check`) turns red, daily and after each push, if that is ever switched off. |
| Secret scanning | Every push, every CI run | GitHub refuses a push containing a known kind of credential. CI scans the full history for credential shapes and for hard-coded fallbacks such as `process.env.JWT_SECRET \|\| '…'`. The settings check refuses any signing secret ever published here (`src/server/deploy/published-secrets.ts`). |
| Production backup (`.github/workflows/backup.yml`) | Nightly | Copies production out of Turso, proves the copy restores, encrypts it and stores it with another provider. Fails, and emails you, when a setting is missing or any step fails. |
| Smoke test (`.github/workflows/deploy-check.yml`) | After every successful deploy | Checks the deployment from the outside: https with a valid certificate, `http://` redirecting to it, no redirect loops, no mixed content, and `/api/health` answering with its database. Run it yourself with `npm run smoke -- https://your-address`. |

### One-time setup

1. **Database:** create a Turso database. The deployed file system is read-only, so a SQLite file cannot work there. Its backups are Turso's point-in-time recovery; `npm run db:backup` is for local files only. Production's is in `aws-eu-west-1` (Ireland), beside the functions, which `vercel.json` pins to Vercel's `dub1` (Dublin): every signed-in request reads its session from the database. To move one, move both; the settings check refuses a deploy whose database hostname names a different region.
2. **Vercel → Settings → Environment Variables**, for Production and for Preview: every setting `.env.example` marks as required in production. Give Preview its own database, so previews never change production data. On Vercel, `TRUSTED_PROXY_HOPS` is `1`.
3. **Vercel → Settings → Domains:** add the public address and follow Vercel's DNS instructions. Set the same address as `APP_URL`, and as the repository variable `PRODUCTION_URL` (GitHub → Settings → Secrets and variables → Actions → Variables).
4. **Vercel → Settings → Deployment Protection → Protection Bypass for Automation:** create a secret and save it in GitHub as the repository secret `VERCEL_AUTOMATION_BYPASS_SECRET`, so the smoke test can check protected previews.
5. **Protect `main`:** `gh auth login`, then `npm run repo:protect`. It requires a pull request and the `Code Quality & Unit Tests` check for everyone, turns on secret scanning with push protection, and confirms the result. Then only code that passed CI reaches production.
6. **Signing secrets:** generate `JWT_SECRET` and `API_SIGNING_SECRET` fresh for each environment (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`), never reuse one from a file or a test. Changing `JWT_SECRET` signs everyone out once; that is the cost of retiring one that may have leaked.
7. **Uptime monitor:** nothing else watches production between deploys, and Vercel does not act on `/api/health`. In a free UptimeRobot or Better Stack account, add an HTTP monitor:

   | Setting | Value |
   |---|---|
   | URL | `$PRODUCTION_URL/api/health` |
   | Method | `GET`, no headers: the public answer is enough, so `HEALTH_CHECK_TOKEN` stays out of a third party's hands |
   | Interval | 1–5 minutes, the shortest the plan allows |
   | Timeout | 10 seconds |
   | Up when | status `200` and the body contains `"status":"ok"` (a database outage answers `503` `"degraded"`; Redis unreachable answers `200` `"impaired"`, which this also catches) |
   | Alert | after 2 failed checks in a row, by email and, if offered, SMS or a phone app |

   Then pause the database (or break `DATABASE_AUTH_TOKEN` on a preview) once to see the alert arrive.

8. **Error tracking:** create a Sentry project (platform: Next.js) and set the four `SENTRY` settings above for Production and Preview. Then:
   - **Alerts → Create Alert → Issues:** "A new issue is created" and "An issue is seen more than 10 times in 1 hour", each notifying you by email (and Slack or the phone app, if you use them). Filter by `environment:production` so previews do not page you.
   - **Settings → Security & Privacy:** turn on *Data Scrubber* and *Use Default Scrubbers*, and *Prevent Storing of IP Addresses*. The app already scrubs every event before it is sent (`src/lib/redact.ts`); this is a second net.
   - Check it works: on a preview, open the browser console and run `setTimeout(() => { throw new Error('Sentry test') })`. The error should appear in Sentry within a minute, with readable file names.

### Logs and error reports

Server code logs through `src/lib/logger.ts`, never `console` (`src/lib/server-logging.test.ts` fails otherwise). Each line is one JSON object: `timestamp`, `level`, `message`, and a `context` that includes `requestId`, `route`, `method` and, once the session is checked, `userId`, with no code passing them by hand (`src/lib/request-context.ts`). `logger.error` also reports to Sentry.

Nothing secret or personal leaves the app in a log line or an error report. `src/lib/redact.ts` checks every field name (anything containing `password`, `token`, `secret`, `apikey`, `authorization`, `cookie`, `signature` and similar is replaced) and every piece of text, whatever its field (JSON Web Tokens, `Bearer` values, credentials in URLs, secret query parameters, provider keys, card numbers and email addresses are replaced). Error messages and stack traces go through the same check. Sentry events additionally lose their cookies, and their user is reduced to an id.

### Rolling back

Each release that passed CI and the smoke test is tagged (`git tag v0.1.0 && git push origin v0.1.0`), so the last good version is easy to find: its deployment is the one built from that tag's commit.

Vercel keeps every deployment. To return production to an earlier one:

- **Dashboard:** Vercel → Deployments → the last good production deployment → ⋯ → **Instant Rollback**.
- **Command line:** `npx vercel rollback <deployment-url>`, or `npx vercel rollback` for the previous one.

Then run `npm run smoke -- $PRODUCTION_URL`. After a rollback, new pushes to `main` still build, but none goes live until you promote one (⋯ → **Promote**).

A rollback brings back old code but keeps the current database. That is safe because migrations only add: `src/server/maintenance/migrations.test.ts` fails any migration that drops, retypes or requires a column the previous deploy relies on. The one exception is recorded there: never roll back past the first deploy that includes `20261015055001_add_refresh_token_rotation`, because older code cannot sign anyone in on that schema.

Practise once after the first good deploy: deploy a harmless change, roll back to the deployment before it, run the smoke test, then promote the newest deployment again.

---

## 💸 Costs and usage

The app pays for email (Resend), posts to X, database reads and writes (Turso), Redis and hosting (Vercel). LinkedIn, Threads and Facebook have quotas but no charges.

### Limits in the app

| What | Limit |
|---|---|
| Emails to one address | 5 a day, all kinds together |
| Requests that send email (sign-up, forgot password, resend code) | 20 a day per network address, plus 10 a minute each |
| All email | `EMAIL_DAILY_BUDGET` a day (default 300); password-change notices always go out |
| Note writes | 240 a minute per owner, 600 per network address; guests create 100 notes an hour per address and keep at most 200 |
| Publishing | 5 requests a minute and 20 an hour per user; 50 posts a day per user, one per account published to |

In production these are shared between server instances through `REDIS_URL` (a `rediss://` address), which the deploy settings check requires. The daily post limit is counted from the posts themselves, so it holds even without Redis.

### What is being spent

Every call that reaches a paid provider is recorded (table `UsageEvent`, kept 400 days) and logged as `event: paid_call`. To see calls, failures and cost by feature, and per account per month:

```bash
npm run usage:report                 # last 30 days, local database
npm run usage:report -- --days 7
DATABASE_URL=libsql://… DATABASE_AUTH_TOKEN=… USAGE_PRICE_RESEND=0.0004 npm run usage:report   # production
```

Set `USAGE_PRICE_<PROVIDER>` (US dollars per unit, from your plan) to turn counts into cost; the report lists any provider still unpriced.

### Caps to set with each provider

The app's limits stop abuse; only the providers can stop a bill. Menus change, so look for these in each provider's billing settings. Set them once, and note here what you set:

| Provider | Where | Set |
|---|---|---|
| Vercel | Team settings → Billing → Spend Management (Pro plan) | A monthly amount, with alerts and pausing the project when it is reached |
| Turso | Organization billing and usage settings | Alerts on rows read and written, and a spending limit |
| Resend | Account usage and plan settings | A plan whose daily limit is above `EMAIL_DAILY_BUDGET`; watch bounce and complaint rates |
| X | Developer portal, billing for the API | A credit or spending limit for the API |
| Redis (Upstash or another host) | The database's budget or plan settings | A monthly budget, and a plan whose **connection limit** is well above the number of function instances at peak: each warm instance holds one connection. At the limit, new instances fall back to counting rate limits on their own, which weakens sign-in protection without an error a visitor would see. |

---

## 🗺️ Planned Upgrades

| Upgrade | Impact |
|---------|--------|
| Migrate to SQLite + Prisma (one-file swap in `lib/db.ts`) | Eliminates write race conditions, adds ACID transactions, enables complex queries |
| Add Zod validation on all API routes | Type-safe input validation with descriptive per-field error responses |

---

## 📄 License

MIT
