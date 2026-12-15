# BlogSphere

A full-stack publishing platform: an editorial reading site for the public, and dashboards for writers, editors and administrators. It runs on PostgreSQL, enforces every permission on the server, and has no mock data paths.

**Stack**

| Part | Technologies |
|---|---|
| Client | React 19, Vite, TypeScript, Tailwind CSS 4, React Router, Zustand, TanStack Query, TipTap 3, Recharts, Socket.IO client |
| API | Node.js, Express, TypeScript, Prisma 7 (pg adapter), PostgreSQL 16, Zod, Socket.IO, Cloudinary, Nodemailer |
| Auth | JWT access tokens, rotating refresh tokens, Google sign-in, email verification |
| Tests | Vitest + Supertest (API), Vitest + Testing Library (client), Playwright (end to end) |

---

## Contents

- [Features](#features)
- [Project layout](#project-layout)
- [Quick start (local)](#quick-start-local)
- [Demo accounts](#demo-accounts)
- [Database](#database)
- [Testing](#testing)
- [Configuration](#configuration)
- [Security](#security)
- [Deployment](#deployment)
- [API documentation](#api-documentation)

---

## Features

**Reading**

- **Homepage:** featured lead story, trending (an engagement score that decays with age), latest, recommended (from followed writers and the categories of articles you liked), most read, popular topics, writers to follow, and a newsletter sign-up.
- **Article cards:** cover, title, excerpt, author, category, date, reading time and views.
- **Article page:** like, bookmark, share, copy link, report, and follow the author. Comments are threaded three levels deep, can be liked, and update live through Socket.IO. Related articles appear at the end.
- **Search:** PostgreSQL full-text search on a weighted `tsvector`, plus author, category and tag matches. You can filter by date, category, writer and reading time, sort by relevance, newest, oldest, popular or liked, page through results, get suggestions as you type, and keep a search history.
- **SEO:** custom slugs, meta title and description, canonical URLs, Open Graph and Twitter cards, JSON-LD `BlogPosting`, `sitemap.xml`, `robots.txt`, and server-rendered share previews for social crawlers.
- **Look and feel:** light and dark themes, skeleton loaders, toasts, and designed empty and error states.

**Writing (author dashboard)**

- **Editor:** a TipTap editor with headings, bold, italic, underline, strikethrough, lists, quotes, code blocks, links, images, resizable tables, dividers and text alignment.
- **Editing aids:** autosave (2.5 s after you stop typing; a manual save or Ctrl/⌘+S keeps a revision), live word count and reading time, preview, revision history with restore, and a warning before leaving with unsaved changes.
- **Article settings:** cover upload and replace, excerpt, category, up to five tags (with suggestions), slug, SEO fields, and scheduling.
- **Workflow:** Draft → In review → Published or Scheduled, with Changes requested and Archived along the way. Drafts can be deleted, articles archived and restored, and submissions withdrawn.
- **Dashboard:** published, draft, view, like, comment and follower totals, plus recent activity. Writers also manage comments on their articles, see followers, keep bookmarks, read notifications and edit their profile and settings.
- **Analytics:** Today, 7 days, 30 days, 90 days or a custom range, for all articles or one. Shows views, unique readers, likes, comments, bookmarks, engagement rate, a daily trend, referrers, devices and top articles. Each chart can switch to a table view.

**Administration (editors and admins)**

- **Platform overview:** headline stats and platform analytics, including sign-ups.
- **Article review:** approve, or request changes with a note; feature articles on the homepage; archive or restore.
- **Moderation:** hide and restore comments; handle reader reports (hide comment, archive article, resolve, dismiss).
- **Admin only:** user management (roles, suspension), categories, tags (rename, merge, delete), newsletter (subscribers and campaigns, including "draft from latest articles") and the audit log.

**Notifications and newsletter**

- **In-app notifications:** new follower, like, comment, reply, approval, rejection, and a scheduled article going live. They arrive live over Socket.IO and can also be emailed.
- **Newsletter:** double opt-in, recorded consent, one-click unsubscribe on every email, and campaigns that go only to confirmed subscribers.

---

## Project layout

```
blogsphere/
├── server/                     Express API (npm workspace)
│   ├── prisma/
│   │   ├── schema.prisma       21 models: User, UserProfile, UserSession, Article, ArticleRevision, ...
│   │   ├── migrations/         SQL migrations (includes the generated tsvector column + GIN/trigram indexes)
│   │   ├── seed.ts             demo data: users, articles in every status, 90 days of events
│   │   └── seed-data.ts
│   ├── src/
│   │   ├── config/env.ts       Zod-validated environment
│   │   ├── lib/                prisma, jwt, sanitising, storage (Cloudinary/local), mailer, socket, notify, audit
│   │   ├── middleware/         auth + role guards, validation, rate limits, uploads, error handler
│   │   ├── modules/            auth, users, articles, comments, search, analytics, admin, newsletter, ...
│   │   ├── jobs/scheduler.ts   publishes scheduled articles every minute
│   │   ├── app.ts              Express app (exported for tests)
│   │   └── server.ts           HTTP + Socket.IO entry point
│   └── tests/                  Vitest + Supertest suites (real database)
├── client/                     React app (npm workspace)
│   ├── src/
│   │   ├── components/         layout, article, editor, charts, ui
│   │   ├── pages/              public/, auth/, dashboard/, admin/
│   │   ├── lib/ stores/ hooks/
│   │   └── index.css           design tokens (light + dark)
│   ├── e2e/                    Playwright specs
│   └── vercel.json             SPA + API rewrites + crawler share previews
├── docs/API.md                 endpoint reference
├── docs/DEPLOYMENT.md          Vercel + Render + Cloudinary + Docker
├── docker-compose.yml
└── render.yaml
```

---

## Quick start (local)

**Requirements**

- Node.js 20.19 or later (22 LTS recommended)
- PostgreSQL 14 or later. On a Mac: `brew install postgresql@16 && brew services start postgresql@16`

**1. Install the dependencies.** From inside the unzipped `blogsphere` folder, one install covers both workspaces and also generates the Prisma client (`server/src/generated`):

```bash
npm install
```

**2. Configure the API.** The defaults work for local development; only the database URL and JWT secret are required.

```bash
cp server/.env.example server/.env
```

**3. Create the database, apply the migrations and load the demo data:**

```bash
createdb blogsphere
npm run db:deploy --workspace server
npm run db:seed --workspace server
```

**4. Start both apps:**

```bash
npm run dev
```

- Reader site: http://localhost:5173
- API: http://localhost:4000 (Vite proxies `/api` to it, so the refresh cookie stays first-party)

Without SMTP configured, emails (verification, password reset, newsletter confirmation) are printed in the API terminal, so you can open the links directly. Without Cloudinary, uploads are saved to `server/uploads/`.

---

## Demo accounts

The seed script creates these accounts. All of them use the password **`Password123`**.

| Role | Email | What to try |
|---|---|---|
| Administrator | `admin@blogsphere.dev` | Users, categories, tags, newsletter, audit log, plus everything editors can do |
| Editor | `editor@blogsphere.dev` | Article review (one submission is waiting), comment moderation, reports (one open spam report) |
| Author | `maya@blogsphere.dev` | Dashboard, analytics with 90 days of data, the editor, notifications |
| Author | `arjun@blogsphere.dev`, `lena@blogsphere.dev` | A scheduled article, a rejected article |
| Reader | `reader@blogsphere.dev` | Likes, bookmarks, follows, comments, and "Start writing" to become an author |

The seed also creates 12 more readers, 16 articles (12 published, plus one each of draft, in review, scheduled and changes requested), about 4,000 recorded views with devices and referrers, likes, bookmarks, threaded comments, follows and newsletter subscribers. Cover photos and avatars are loaded from `picsum.photos` and `pravatar.cc`.

`npm run db:seed --workspace server` wipes the database and reseeds it at any time.

---

## Database

The Prisma schema is `server/prisma/schema.prisma`. It holds the 18 required models plus `VerificationToken`, `NewsletterCampaign` and `SearchHistory`.

**Constraints and indexes**

- **Duplicate prevention:** likes, bookmarks, comment likes and follows use composite primary keys (`[userId, articleId]` and similar). This makes duplicates impossible even under concurrent requests; a test fires five likes at once.
- **Unique fields:** email, username, Google id, slugs, token hashes and unsubscribe tokens.
- **Foreign keys:** every foreign key has an explicit `onDelete` (cascade, or set null for history such as views and audit entries).
- **Query indexes:** each hot query has an index, for example `[status, publishedAt]`, `[authorId, status]`, `[articleId, createdAt]` on events, and `[userId, readAt, createdAt]` on notifications.
- **Search indexes:** `Article.searchVector` is a `GENERATED ALWAYS AS (...) STORED` `tsvector` with a GIN index. A `pg_trgm` index on titles speeds up suggestions.

**Commands** (run from the repository root)

| Command | What it does |
|---|---|
| `npm run db:migrate --workspace server` | Creates and applies a new migration after you change the schema (dev) |
| `npm run db:deploy --workspace server` | Applies pending migrations (production and CI) |
| `npm run db:seed --workspace server` | Resets and seeds the demo data |
| `npm run db:reset --workspace server` | Drops, re-migrates and reseeds |
| `npm run db:studio --workspace server` | Opens Prisma Studio |

---

## Testing

**API tests:** 56 tests against a real PostgreSQL database.

```bash
createdb blogsphere_test
export TEST_DATABASE_URL=postgresql://localhost:5432/blogsphere_test   # match your Postgres user/password
DATABASE_URL=$TEST_DATABASE_URL npm run db:deploy --workspace server
npm test --workspace server
```

Without `TEST_DATABASE_URL`, the suite connects to `postgresql://postgres:postgres@localhost:5432/blogsphere_test`. Every test starts from empty tables. It covers:

| Area | Covered |
|---|---|
| Registration and login | Hashing, duplicate emails, weak passwords, no account enumeration |
| Sessions and tokens | Email verification, refresh-token rotation and reuse detection, logout, password reset, protected routes, tampered tokens |
| Permissions | Readers can't write; authors can't edit others' work or approve their own; editors versus admins |
| Articles | Creation, server-side sanitisation (XSS payloads), unique and custom slugs, editing |
| Drafts and deletion | Autosave without revisions versus manual saves with revisions; draft deletion versus archive and restore |
| Publishing workflow | Submit, approve, reject with a reason, resubmit, notifications, audit log; scheduling and the scheduler job |
| Interactions | Likes (including five concurrent requests), bookmarks, follows, nested comments with a depth limit, comment likes, reports |
| Search | Full-text ranking, author, category and tag matches, every filter, sorting, pagination, suggestions, history, special characters |
| Admin | Statistics, role changes, suspension, comment and report moderation, category and tag merging, newsletter double opt-in, campaigns and unsubscribe |
| Analytics | View de-duplication, bots and authors ignored, no stored IPs, range totals, unique readers, engagement, daily series, custom ranges |
| Uploads | Real PNG upload and replacement, fake images rejected by magic bytes, SVG rejected, 5 MB limit, ownership checks |

**Client unit tests:** 11 tests covering formatting, HTML sanitising, UI components and route guards.

```bash
npm test --workspace client
```

**End-to-end tests:** 7 Playwright tests that drive real browsers against the running app and the seeded database. If the dev servers aren't running, Playwright starts them.

```bash
npm run db:seed --workspace server
npx --workspace client playwright install chromium
npm run test:e2e --workspace client
```

The browser flows are:

- The homepage sections render.
- A reader likes and bookmarks an article.
- A reader comments on an article.
- Search finds articles and filters apply.
- The dashboard redirects signed-out visitors to sign in.
- An author writes an article (autosave, preview, submit), an editor approves it, and it is readable on the site.
- Readers are blocked from the admin panel.

**Type checks and production builds:**

```bash
npm run typecheck
npm run build
```

---

## Configuration

The API variables are listed and explained in [`server/.env.example`](server/.env.example), and the client variables in [`client/.env.example`](client/.env.example).

| Feature | How to turn it on |
|---|---|
| Google sign-in | Create an OAuth **Web** client in Google Cloud Console and add your site under *Authorized JavaScript origins*. Set `GOOGLE_CLIENT_ID` (API) and `VITE_GOOGLE_CLIENT_ID` (client). The Google button only appears when the client id is set |
| Email | Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM` (any provider: Resend, Brevo, Mailgun, Gmail app password) |
| Cloudinary | Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`. Images are resized to at most 2000 px with automatic format and quality |

---

## Security

| Area | What's in place |
|---|---|
| Passwords | bcrypt with 12 rounds. Reset and verification tokens are random, stored only as SHA-256 hashes, single-use, and expire |
| Sessions | 15-minute JWT access tokens (HS256 with issuer and audience checks). Refresh tokens are httpOnly cookies, rotated on every use and kept in families: reusing an old token revokes the family. Users can list and revoke devices; a password change signs out other devices, and suspension revokes everything |
| Authorization | Role guards on every route, plus ownership checks in handlers. Roles are re-read from the database on each request. Other people's drafts are never exposed, even to staff |
| Input | Zod schemas on every body, query and params. Prisma parameterises every query, including the raw SQL used for search and analytics |
| XSS | Article HTML goes through a server-side `sanitize-html` allow-list (tags, attributes, `text-align` only, http/https/mailto links, forced `rel="noopener noreferrer nofollow"`), and DOMPurify runs again in the browser. Comments are stored as escaped plain text. JSON-LD is escaped. The API sends a strict CSP |
| Uploads | Allowed types are verified by magic bytes, with a 5 MB limit and random file names. Files are served with `nosniff`, and SVG is refused |
| Transport and headers | Helmet, a CORS allow-list with credentials, `trust proxy`, and a configurable SameSite cookie policy |
| Abuse | Rate limits on the whole API, plus stricter ones for auth, writes and uploads. Reports are de-duplicated per person |
| Audit | Registrations, password resets and changes, role and suspension changes, approvals, rejections, featuring, archiving, deletion, staff edits, comment moderation, report resolution, category and tag changes, and campaign sends are all logged |
| Privacy | Analytics never store IP addresses (a daily-rotating salted hash is used). The newsletter records consent and honours unsubscribe |

---

## Deployment

See **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**. In short:

- **Frontend:** Vercel. `client/vercel.json` proxies `/api` to Render, so cookies stay first-party.
- **Backend:** Render. `render.yaml` defines the API and a managed PostgreSQL database.
- **Images:** Cloudinary.
- **Alternative:** `docker compose up --build` runs the whole stack.

## API documentation

See **[docs/API.md](docs/API.md)**.
