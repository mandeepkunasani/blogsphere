# BlogSphere API reference

Base URL: `/api` (for example `http://localhost:4000/api`). Every request and response body is JSON, except uploads (`multipart/form-data`, field name `image`) and the SEO routes.

## Conventions

**Authentication.** Send the access token as `Authorization: Bearer <token>`. Access tokens are JWTs (HS256) that live for 15 minutes. The refresh token is a random 48-byte value. It travels in the `bs_refresh` cookie (httpOnly, path `/api/auth`), and the database stores only its SHA-256 hash.

**Roles.** Roles are ranked `READER < AUTHOR < EDITOR < ADMIN`. "Author+" means the AUTHOR role or higher. The server checks the role on every request and reads it fresh from the database, so a role change or a suspension takes effect immediately.

**Pagination.** List endpoints accept `page` (from 1) and `limit` (at most 50). They return `{ items, meta: { total, page, limit, totalPages } }`.

**Errors.** Errors come back as `{ error: { code, message, details? } }`.

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `BAD_REQUEST`, `UPLOAD_ERROR` | Invalid input. For validation errors, `details` is `[{ path, message }]` |
| 401 | `UNAUTHORIZED` | Missing or expired token |
| 403 | `FORBIDDEN` | Wrong role, not the owner, suspended, or email not verified |
| 404 | `NOT_FOUND` | Missing, or not visible to you |
| 409 | `CONFLICT` | Duplicate (email, username, slug, report) |
| 429 | `RATE_LIMITED` | Too many requests |

**Rate limits.** Each window is 15 minutes per IP unless noted.

| Scope | Limit |
|---|---|
| API overall | 600 |
| Auth endpoints | 25 |
| Writes (likes, comments, follows, reports) | 60 per 10 min |
| Uploads | 60 per hour |

---

## Auth: `/api/auth`

| Method | Path | Auth | Body or notes |
|---|---|---|---|
| POST | `/register` | — | `{ name, email, password, username?, wantsToWrite? }`. The password needs 8+ characters with a letter and a number. Sends a verification email. Returns `{ user, accessToken }` and sets the cookie |
| POST | `/login` | — | `{ email, password }`. Same response as `/register` |
| POST | `/google` | — | `{ credential }`: the Google Identity Services ID token. Creates or links the account |
| POST | `/refresh` | cookie | Rotates the refresh token and returns `{ user, accessToken }`. Reusing an old token revokes the whole session family |
| POST | `/logout` | cookie | Revokes the current refresh token |
| POST | `/logout-all` | user | Revokes every session |
| GET | `/me` | user | Current user |
| GET | `/sessions` | user | Active sessions, with `current` flagged |
| DELETE | `/sessions/:id` | user | Signs one device out |
| POST | `/verify-email` | — | `{ token }` from the email. Tokens are single-use and last 24 hours |
| POST | `/resend-verification` | user | Sends a new verification email |
| POST | `/forgot-password` | — | `{ email }`. Gives the same answer whether or not the account exists |
| POST | `/reset-password` | — | `{ token, password }`. Revokes all sessions. Tokens last 1 hour |
| PATCH | `/password` | user | `{ currentPassword?, newPassword }`. Signs other devices out |

## Users: `/api/users`

| Method | Path | Auth | Notes |
|---|---|---|---|
| PATCH | `/me` | user | `{ name?, username?, bio?, website?, location?, twitter?, github?, emailNotifications? }` |
| POST | `/me/avatar` | user | Multipart `image` |
| POST | `/me/become-author` | reader | Upgrades the account from READER to AUTHOR |
| GET | `/me/bookmarks` | user | Paginated article cards |
| GET | `/me/followers`, `/me/following` | user | Paginated users |
| GET | `/:username` | optional | Public profile with stats and `isFollowing` |
| GET | `/:username/articles` | — | That writer's published articles |
| POST / DELETE | `/:id/follow` | user | Idempotent. Returns `{ following, followers }` |

## Articles: `/api/articles`

### Reading

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/` | — | Published articles. Query: `category`, `tag`, `author` (username), `sort=latest\|popular\|trending` |
| GET | `/home` | optional | `{ featured, trending, latest, recommended, mostRead, categories, authors }` |
| GET | `/slug/:slug` | optional | Full article, plus `isLiked`, `isBookmarked`, `isFollowingAuthor`. The owner and editors can preview unpublished articles (`isPreview: true`) |
| GET | `/:id/related` | — | Up to 4 related articles (shared tags count double, then same category) |
| POST | `/:id/view` | optional | `{ referrer? }`. Counts a read; see [Analytics](#analytics-apianalytics) |
| POST / DELETE | `/:id/like` | user | Idempotent. Returns `{ liked, likeCount }` |
| POST / DELETE | `/:id/bookmark` | user | Idempotent |

### Writing (author+)

| Method | Path | Notes |
|---|---|---|
| GET | `/mine` | Your articles. Query: `status`, `q`. Also returns `counts` per status |
| POST | `/` | Creates a draft from the fields in [Article fields](#article-fields) |
| GET | `/:id/edit` | Editable document, including the TipTap JSON. Owner or editor+ |
| PATCH | `/:id` | Updates the article from the fields in [Article fields](#article-fields). Saves a revision unless `autosave: true` |
| POST / DELETE | `/:id/cover` | Uploads or replaces the cover (multipart `image`), or removes it |
| POST | `/:id/submit` | `{ scheduledAt? }`. See [Publishing workflow](#publishing-workflow). Needs a verified email, a title and at least 20 words |
| POST | `/:id/withdraw` | Moves a pending or scheduled article back to DRAFT |
| POST | `/:id/archive` | From any status to ARCHIVED |
| POST | `/:id/restore` | Brings back an archived article. See [Publishing workflow](#publishing-workflow) |
| DELETE | `/:id` | The owner can delete DRAFT or REJECTED articles; admins can delete any |
| GET | `/:id/revisions` | Up to 50 versions |
| POST | `/:id/revisions/:revisionId/restore` | Restores that version's content |

#### Article fields

`POST /` and `PATCH /:id` accept these fields:

- `title`
- `contentHtml`
- `content` (TipTap JSON)
- `excerpt`
- `categoryId`
- `tags[]` (at most 5)
- `slug`
- `metaTitle`
- `metaDescription`
- `canonicalUrl`
- `scheduledAt`
- `autosave` (`PATCH` only)

#### Publishing workflow

What `submit` does depends on your role:

- **Authors:** the article becomes PENDING_REVIEW.
- **Editors and admins:** the article becomes PUBLISHED, or SCHEDULED if `scheduledAt` is set.

What `restore` does depends on the article's history:

- **Published before archiving:** it goes back to PUBLISHED.
- **Anything else:** it returns to DRAFT.

The server sanitizes `contentHtml` with an allow-list and recomputes `contentText`, `wordCount` and `readingTime` at 238 words per minute, plus 12 seconds per image.

## Comments: `/api/comments`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/article/:articleId` | optional | Nested tree (up to 3 levels) with `isLiked`. Removed comments keep their place only if they have replies |
| POST | `/` | verified user | `{ articleId, parentId?, content }`. Content is plain text, up to 2,000 characters |
| PATCH | `/:id` | comment author | `{ content }` |
| DELETE | `/:id` | see notes | The comment author marks it DELETED. The article's author or an editor+ marks it HIDDEN |
| POST / DELETE | `/:id/like` | user | Idempotent |
| GET | `/on-my-articles` | author | Comments on your articles |

When a comment is added or removed, Socket.IO emits `comment:new` or `comment:removed` to the room `article:<id>`.

## Search: `/api/search`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/` | optional | See query parameters below. Signed-in searches are added to your history |
| GET | `/suggest?q=` | — | `{ articles, authors, categories, tags }` |
| GET / DELETE | `/history` | user | Your last 10 searches, or clear them |
| DELETE | `/history/:id` | user | Removes one entry |

Query parameters for `GET /`:

- `q`
- `category` (slug)
- `author` (username)
- `tag` (slug)
- `from`, `to` (`YYYY-MM-DD`)
- `minRead`, `maxRead` (minutes)
- `sort=relevance|newest|oldest|popular|liked`
- `page`, `limit`

`q` runs `websearch_to_tsquery` against a weighted, generated `tsvector` (title A, excerpt B, body C) with a GIN index. It also matches author names, category names and tag names.

## Notifications: `/api/notifications` (user)

| Method | Path | Notes |
|---|---|---|
| GET | `/` | `?unread=true`. Returns items plus the `unread` count |
| GET | `/unread-count` | `{ unread }` |
| POST | `/read-all` | Marks everything read |
| POST | `/:id/read` | Marks one read |
| DELETE | `/:id` | Deletes one |

Types:

- `NEW_FOLLOWER`
- `ARTICLE_LIKE`
- `NEW_COMMENT`
- `COMMENT_REPLY`
- `ARTICLE_APPROVED`
- `ARTICLE_REJECTED`
- `ARTICLE_PUBLISHED` (a scheduled article went live)

New notifications are pushed live as the `notification` event to the Socket.IO room `user:<id>`. To join it, connect with `auth: { token }`. They are also emailed when the user has verified their email and has `emailNotifications` on.

## Analytics: `/api/analytics`

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/author/overview` | author | All-time totals by status, followers and recent activity |
| GET | `/author` | author | `range=today\|7d\|30d\|90d\|custom` (with `from` and `to`), plus optional `articleId` |
| GET | `/platform` | editor+ | Same as `/author` but platform-wide, plus a `signups` series |

Range responses contain:

- `totals`: `{ views, uniqueReaders, likes, comments, bookmarks, engagementRate }`
- `series`: one entry per UTC day
- `topArticles`
- `referrers`
- `devices`

Every figure is aggregated from the event tables (`ArticleView`, `ArticleLike`, `Comment`, `Bookmark`) for the requested range.

Reads are counted with these rules:

- **Privacy:** each read stores `sha256(salt + day + ip + user-agent)`. The raw IP is never stored, and the daily salt means readers can't be linked across days.
- **Deduplication:** the same visitor counts at most once per article every 30 minutes.
- **Exclusions:** bots and the article's own author are ignored.
- **Unique readers:** counted as distinct `userId`, or distinct visitor hash for signed-out readers.
- **Engagement rate:** (likes + comments + bookmarks) ÷ views × 100.

## Reports: `/api/reports`

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/` | user | `{ articleId, commentId?, reason, details? }`. You can't report your own content, and only one open report per item per person |

`reason` is one of `SPAM`, `HARASSMENT`, `HATE_SPEECH`, `MISINFORMATION`, `PLAGIARISM` or `OTHER`. `OTHER` needs `details`.

## Admin: `/api/admin` (editor+, except where marked admin)

| Method | Path | Notes |
|---|---|---|
| GET | `/stats` | `{ users, authors, articles, published, pending, scheduled, comments, openReports, subscribers }` |
| GET | `/users` | **admin**. Query: `q`, `role`, `suspended` |
| PATCH | `/users/:id` | **admin**. `{ role?, isSuspended? }`. Suspending revokes every session. You can't change your own account |
| GET | `/articles` | Query: `status`, `q`. Other people's drafts are never listed |
| POST | `/articles/:id/approve` | PENDING_REVIEW → PUBLISHED, or SCHEDULED if `scheduledAt` is in the future. Notifies the author |
| POST | `/articles/:id/reject` | `{ reason }` (at least 5 characters). Notifies the author |
| POST | `/articles/:id/feature` | `{ featured }`. Published articles only |
| GET | `/comments` | Query: `status=VISIBLE\|HIDDEN`, `q` |
| POST | `/comments/:id/hide`, `/comments/:id/restore` | Hides or restores a comment |
| GET | `/reports` | Query: `status=OPEN\|RESOLVED\|DISMISSED` |
| POST | `/reports/:id/resolve` | `{ action, note? }`. Closes every open report on the same item |
| GET | `/audit-logs` | **admin**. Query: `entityType`, `action` |

`action` is one of `dismiss`, `hide_comment`, `archive_article` or `none`.

### Categories and tags

| Method | Path | Auth |
|---|---|---|
| GET | `/api/categories`, `/api/categories/:slug` | — |
| POST, PATCH, DELETE | `/api/categories/:id?` (`{ name, description?, color? }`) | admin |
| GET | `/api/tags?q=&limit=`, `/api/tags/:slug` | — |
| PATCH | `/api/tags/:id` (`{ name }`) | admin |
| POST | `/api/tags/:id/merge` (`{ intoId }`) | admin |
| DELETE | `/api/tags/:id` | admin |

## Newsletter

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/newsletter/subscribe` | optional | `{ email, consent: true }`. Double opt-in: sends a confirmation link |
| POST | `/api/newsletter/confirm` | — | `{ token }` |
| POST | `/api/newsletter/unsubscribe` | — | `{ token }`. Every campaign email carries a link with this token |
| GET | `/api/newsletter/me` | user | Your subscription status |
| GET | `/api/admin/newsletter/subscribers` | admin | Query: `status`, `q`. Also returns `counts` |
| DELETE | `/api/admin/newsletter/subscribers/:id` | admin | |
| GET / POST | `/api/admin/newsletter/campaigns` | admin | `{ subject, bodyHtml }`. The HTML is sanitized |
| GET | `/api/admin/newsletter/campaigns/latest-draft` | admin | Builds a draft from articles published since the last campaign |
| PATCH / DELETE | `/api/admin/newsletter/campaigns/:id` | admin | Drafts only |
| POST | `/api/admin/newsletter/campaigns/:id/send` | admin | Sends to ACTIVE subscribers only |

## Uploads

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/uploads/image` | author+ | Inline editor images. Returns `{ url }` |

Upload rules:

- **Formats:** JPEG, PNG, GIF and WebP only. The server checks the file's magic bytes, not the extension or the client's MIME type, and SVG is refused.
- **Size:** 5 MB maximum.
- **Storage:** Cloudinary when it's configured; otherwise `server/uploads/` behind random file names.

## SEO and health (served from the API root)

| Path | Notes |
|---|---|
| `GET /robots.txt` | Allows everything except `/dashboard`, `/admin` and `/api`. Points to the sitemap |
| `GET /sitemap.xml` | Published articles, categories, tags and writers |
| `GET /share/article/:slug` | Server-rendered Open Graph, Twitter Card and JSON-LD `BlogPosting` metadata for social crawlers |
| `GET /health` | Database check |

On Vercel, `/share/article/:slug` receives bot traffic through the rewrite in `client/vercel.json`.
