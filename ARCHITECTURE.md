# Hobbygrid architecture

How the code is organised, which way dependencies may point, and why. The
rules marked **enforced** fail `pnpm nx run-many -t lint` when broken.

## The monorepo

```
apps/
  web/        Angular 18 SPA (standalone components, signals)
  api/        NestJS REST API + BullMQ worker, Postgres via Prisma
services/
  ai/         optional FastAPI service (background removal, upscale)
packages/
  types/      shared models, DTOs and pure grid helpers (RLE codec,
              grid validation, cell counting, CSV, paint-by-number
              regions, stray-stitch and small-area clean-up, partial
              stitches)
  color/      color math: CIELAB, CIEDE2000, quantizers, DMC dataset and
              matching, symbols, thread/drill estimates
```

`apps/*` may depend on `packages/*`; packages depend only on each other;
apps never import each other. **Enforced** by `@nx/enforce-module-boundaries`.

Anything both the browser and the server must agree on lives in a package,
so it exists exactly once: the grid format and its validation, how many
skeins a stitch count needs, how a CSV is quoted, the 500-cell size limit.

## The web app: five layers

```
apps/web/src/app/
  domain/        pure logic - no Angular, no RxJS, no I/O
    grid/          grid ops, flood fill, shapes, stitch font, regions, row tally
    pattern/       per-type rules, stats, progress codec
    editor/        tools, shortcut resolver, undo history
    image/         photo prep: rotate, flip, crop, tone, downscale (RGBA)
  core/          app-wide singletons: auth, API client, settings, browser
                 storage and downloads, confirm dialogs, interceptors
  data-access/   one service per API resource, the pattern library loader,
                 the thread stash store
  shared/        reusable UI: the ui kit, the pattern canvas, thumbnails,
                 the DMC thread search
  features/      one folder per routed page
```

Allowed imports (**enforced** with `no-restricted-imports`):

| Layer          | May import                            |
| -------------- | ------------------------------------- |
| `domain/`      | `domain/`, `@hobbygrid/*`             |
| `core/`        | `core/`, `domain/`, packages, Angular |
| `data-access/` | `core/`, `domain/`, packages, Angular |
| `shared/`      | everything except `features/`         |
| `features/*`   | everything except **another** feature |

Imports between folders use the `@app/...` alias; `../` imports are banned
(**enforced**), and `./` is for files in the same folder. Imports are ordered:
packages, `@hobbygrid/*`, `@app/*`, then `./local`.

### Why these layers

- **`domain/` is where the interesting code lives** - flood fill, region
  labelling, stitch-font rendering, run-length intersection - and keeping it
  free of Angular makes it trivial to test and reuse. Templates, the editor
  and the shopping list all draw on it.
- **Features are leaves.** Before this structure, 14 imports went sideways
  between features (templates reached into the editor for its font;
  shopping reached into the stash page). Anything two features need now
  moves down a layer.
- **`data-access/` hides where data comes from.** The thread stash lives in
  browser storage today (see PLAN.md assumption #14); pages only talk to
  `StashStore`, so moving it to the API later touches one class.

## Key design decisions

- **Grids are run-length encoded on the wire and in the database**
  (`EncodedRow[]`), and decoded to one `Int16Array` per row in the editor.
  `-1` is an empty cell.
- **Half and quarter stitches live in `meta.partialStitches`** and share
  the overlay canvas with backstitch. Each covers some of a cell's four
  corner-to-centre legs; no two may share one (`findPartialStitchProblem`).
- **The image advisor is the conversion pipeline run small**: the same
  `stitchPixels` + `buildGridFromPixels` on at most 120x120 cells, plus face
  detection (`imaging/faces`, an OpenCV Haar cascade ported to TypeScript),
  so its preview and numbers match what a conversion produces.
- **Backstitch lives in `meta.backstitches`** as corner-to-corner lines and
  is drawn on its own overlay canvas above the cells, so line edits and cell
  edits never force each other to repaint.
- **Rows are immutable in the editor.** An edit replaces only the touched
  rows with new arrays. This one rule is what makes three things cheap:
  the canvas repaints only rows whose reference changed, undo snapshots hold
  row references instead of copies, and `RowTally` caches colour counts per
  row object.
- **The store owns all editing rules; components stay thin.** `EditorStore`
  turns pointer input into grid changes and undo steps; `GridCanvas` only
  draws and reports cells; keyboard input goes through the pure
  `resolveShortcut`, and the component just dispatches the resulting action.
- **Undo history is bounded** (200 steps) because some steps are
  whole-pattern snapshots (resize, flip, rotate, palette clean-up).
- **One place per per-type rule.** "What does a diamond pattern default to,
  measure in, buy by?" is answered in `domain/pattern/pattern-rules.ts` and
  `materialColumnLabel` in `packages/color`, never inline.
- **The API validates every grid it stores** (`findGridProblem`): row count,
  row widths, run lengths and palette indices must match the pattern, and
  stitching progress must match its size. Width and height are capped at 500,
  and the JSON body limit is 8 MB to fit the largest valid pattern.
- **Sharing is a bearer token on the pattern** (`patterns.shareToken`, 192
  random bits, base64url). `/p/:token` in the web app reads
  `GET /api/shared/:token`, which returns an explicit `PublicPattern` built
  field by field (`sharing/public-pattern.mapper.ts`): chart, palette, sizing,
  backstitches and the listing's title/licence/credit - never ids, the
  owner, their email or name, projects, stitching progress or conversion
  details. Revoking clears the token (old links 404, and the gallery listing
  goes too); regenerating replaces it. Public routes are rate limited per IP
  in memory (`common/rate-limit`, 60/min per instance).
- **The gallery is a listing on top of a share** (`gallery_listings`): title,
  description, craft, licence, an optional credit name and the time the owner
  confirmed they hold the rights. Cards get a downsampled preview (at most
  48 cells a side) built from the grid on each request, so there are no stored
  images or storage URLs to serve. Paging is keyset (newest: `publishedAt,id`;
  most copied: `copyCount,id`) with an opaque cursor. A "view only" (all
  rights reserved) licence refuses copies in the API, not just in the UI.
- **Moderation**: signed-in users can report a shared pattern once each
  (`pattern_reports`, unique per reporter). At `REPORT_HIDE_THRESHOLD` (3)
  open reports the listing gets `hiddenAt` and drops out of the gallery
  pending review; republishing does not clear it while those reports are
  open. The share link itself keeps working.
- **Roles**: `users.role` is `user`, `moderator` or `admin`. No endpoint or
  DTO can set it (granted with SQL, or `ADMIN_EMAILS` promoting existing
  accounts at start-up). `@Roles()` + `RolesGuard` (after `JwtAuthGuard`)
  protect routes; the guard reads the role from the database on each request
  rather than from the JWT, so demotions apply immediately. The web app only
  uses `User.role` to show the Moderation link and guard `/moderation`.
- **Review queue** (`/api/moderation`, moderators and admins): open reports
  grouped by pattern, oldest open report first, keyset-paged on
  (oldest open report, pattern id). Resolving records `resolvedAt`,
  `resolvedById`, an optional note and whether the link was revoked on each
  report. _Dismissed_ closes the chosen (or all) open reports and recomputes
  visibility with the same threshold: the listing comes back once fewer than
  3 stay open. _Removed_ marks every open report `actioned`, deletes the
  listing and sets `patterns.galleryRemovedAt`, which stops the owner from
  republishing; the share link keeps working unless the moderator also
  revokes it. Undoing a removal is an SQL change for now.
- **Likes** (`pattern_likes`, primary key pattern + user): only gallery
  listings that are not hidden take them, and owners cannot like their own.
  Liking is written with `ON CONFLICT DO NOTHING`, so it is idempotent.
  `patterns.likeCount` is maintained by a database trigger on insert/delete
  of likes (never by the app), so cascades from deleted accounts keep it
  right; the gallery's "most liked" sort keyset-pages on `likeCount,id`.
  Owners see who liked as display names only (offset-paged, so not even a
  cursor carries a user id).
- **Comments** (`pattern_comments`): plain text, trimmed, 1-1000 code
  points (checked by the DTO, the service via `normalizeCommentBody`, and a
  CHECK constraint); the web app renders them with interpolation only, so
  nothing is parsed as HTML or turned into links. Newest first, keyset-paged
  on `createdAt,id`. Public comments carry the commenter's display name and
  a `mine` flag, never user ids or emails; the pattern's own author is shown
  under the listing's credit name, as on the listing. `authorId` is
  `SET NULL` when an account is deleted, so the comment stays as
  "Deleted user" and the thread keeps making sense; likes and reports by
  that account cascade. Authors edit for 15 minutes and delete any time;
  pattern owners delete comments on their pattern; moderators remove any
  (kept with `removedAt` and their reports actioned). Owners can turn
  comments off per pattern: no new ones, existing ones hidden until turned
  back on. `GET /shared/:token/comments` uses an optional JWT guard: no
  header is anonymous, a bad or expired header is still a 401.
- **Comment reports** (`comment_reports`) reuse the report reasons, one per
  user per comment. At 3 open reports the comment gets `hiddenAt`; the
  review queue lists reported comments next to reported patterns
  (`/api/moderation/comment-reports`), and resolving dismisses (shows it
  again) or removes, with the same audit fields as pattern reports.
- **Abuse limits** (`community/community-rate-limits.ts`, in memory per
  instance like the public lookup limiter): 5 comments or edits per user
  per minute, and one like toggle per user per pattern per second.

## Testing

- Pure code (`domain/`, `packages/*`) gets thorough unit tests, including
  edge cases (500x500 flood fill, misaligned RLE runs, every template).
- Stores and components are tested through their public API with mocked
  data-access services.
- `e2e/` holds Playwright flows against a mocked API.

Run everything: `pnpm nx run-many -t lint test build`.
