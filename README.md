# Hobbygrid

[![CI](https://github.com/Mariam-Srour2003/Hobbygrid/actions/workflows/ci.yml/badge.svg)](https://github.com/Mariam-Srour2003/Hobbygrid/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Latest release](https://img.shields.io/github/v/release/Mariam-Srour2003/Hobbygrid?include_prereleases&sort=semver)](https://github.com/Mariam-Srour2003/Hobbygrid/releases)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)
[![Angular](https://img.shields.io/badge/Angular-18-DD0031?logo=angular&logoColor=white)](https://angular.dev)
[![NestJS](https://img.shields.io/badge/NestJS-E0234E?logo=nestjs&logoColor=white)](https://nestjs.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Nx](https://img.shields.io/badge/Nx-monorepo-143055?logo=nx&logoColor=white)](https://nx.dev)

**Hobbygrid turns a photo (or a blank grid) into a pattern you can actually
make**: a cross-stitch chart, a fuse-bead design, a diamond painting or a
paint-by-number kit. Draw by hand in the editor or convert a photo, then
print the chart and take the shopping list to the craft shop.

<!-- screenshot: converter -->

Formerly StitchCraft; renamed once it grew beyond stitching.

## Features

- **Photo to pattern**: upload a photo, pick the craft, size and number of
  colours; Hobbygrid matches every cell to a real thread, drill or bead
  colour. A photo check warns about blur, tiny faces and busy backgrounds
  first.
- **Pattern editor**: paint, fill, shapes, mirror drawing, lettering,
  backstitch, half stitches, undo/redo and a live colour legend.
- **Printable charts**: tiled PDF with rulers and a materials page, plus SVG,
  PNG and a paint-by-number kit PDF.
- **Shopping lists**: skeins, drill bags or bead packs per colour, minus what
  is already in your stash.
- **Quality benchmark**: `pnpm nx run api:bench` scores the conversion
  engine on a fixed image set, so changes come with before/after numbers.

## Supported crafts

| Craft            | Colour catalogues                                                    | Exports                                             |
| ---------------- | -------------------------------------------------------------------- | --------------------------------------------------- |
| Cross-stitch     | DMC threads                                                          | PDF chart, SVG, PNG, CSV shopping list (skeins)     |
| Fuse beads       | Perler, Perler Mini, Hama Midi, Hama Mini, Artkal S, Artkal C, Nabbi | PDF chart, SVG, PNG, CSV shopping list (bead packs) |
| Diamond painting | DMC-numbered drills                                                  | PDF chart, SVG, PNG, CSV shopping list (drill bags) |
| Paint by number  | DMC colours as paint references                                      | Paint-by-number kit PDF, PDF chart, SVG, PNG        |

Each craft is one profile in
[`packages/color/src/crafts/craft-profiles.ts`](./packages/color/src/crafts/craft-profiles.ts);
see [CONTRIBUTING.md](./CONTRIBUTING.md#adding-a-new-craft) to add another.

## Quick start

```sh
pnpm install
docker compose up db redis   # Postgres + Redis
cp .env.example .env && pnpm prisma:migrate
pnpm dev:api                 # http://localhost:3000/api
pnpm dev:web                 # http://localhost:4200
```

Full instructions (Docker-only setup, the optional AI service) are under
[Getting started](#getting-started) below.

## Project status

All six milestones from [PLAN.md](./PLAN.md) are built: foundation, the
pattern editor, the classic image converter, diamond-painting mode,
exports, the optional AI microservice, and a polish pass. See PLAN.md for
the full architecture, data model, API contract, and a detailed
per-milestone account of what was built and why (including the scope cuts
made along the way - numbered assumptions #1-13). See
[CONTRIBUTING.md](./CONTRIBUTING.md) for day-to-day workspace conventions.

## Stack

Angular 18 (standalone + signals) · NestJS · PostgreSQL/Prisma ·
Redis/BullMQ · sharp · pdfkit · Python/FastAPI (optional AI service) · Nx
monorepo · pnpm. Full rationale in PLAN.md §1.

## Prerequisites

- Node 20 or newer, the version CI and Docker use (`.nvmrc` pins 20; Corepack ships with it, so no separate pnpm install is needed)
- PostgreSQL and Redis — either via Docker Compose (below) or installed locally.
  Redis is required from the converter onward: it enqueues conversion jobs
  on a BullMQ queue, which needs a reachable Redis to add or process jobs.
  Everything else (auth, projects, patterns, palettes, editor, exports)
  works without Redis running.
- Docker + Docker Compose, if you want the one-command path (see the note
  below — this path hasn't been verified in every environment)
- Python 3.11+, only if you want to run the optional AI microservice
  (`services/ai`) outside Docker

## Getting started

```sh
pnpm install
```

### Option A: Docker Compose (db + redis + api + web)

```sh
docker compose up --build
```

- Web: http://localhost:8080
- API: http://localhost:3000/api

The API container does not run migrations automatically. On first run,
apply the schema from your host machine (see Option B below) while the
containers are up.

> This path hasn't been exercised with a real `docker build` in this
> environment (no Docker CLI available here) — the API's `Dockerfile` is
> correct as far as static review + the equivalent host-side build/run
> steps can confirm (see PLAN.md §7), but hasn't had an actual container
> boot to prove it. Option B below _has_ been run for real, end to end,
> including a live database.

To also run the optional AI microservice:

```sh
docker compose --profile ai up --build
```

...and uncomment `AI_SERVICE_URL` in the `api` service's environment in
`docker-compose.yml` so the API actually calls it. It's off by default -
`onnxruntime` makes for a large image, and the app works fully without it
(background removal/upscale just become no-ops).

### Option B: run apps on the host

```sh
cp .env.example .env
# edit .env with real DATABASE_URL / REDIS_URL for your machine, or:
docker compose up db redis   # start just Postgres + Redis

# apply the Prisma schema (creates apps/api/prisma/migrations on first run)
pnpm prisma:migrate

# optional: seed a demo user + project + pattern
pnpm nx run api:seed

# run both apps (two terminals)
pnpm dev:api    # http://localhost:3000/api
pnpm dev:web    # http://localhost:4200 (proxies /api to :3000 in dev)
```

Demo login after seeding: `demo@hobbygrid.dev` / `demo-password-123`.

To also run the AI service on the host (see `services/ai/README.md` for
details):

```sh
cd services/ai
python -m venv .venv && source .venv/bin/activate   # .venv\Scripts\activate on Windows
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
# then set AI_SERVICE_URL=http://localhost:8000 in your .env
```

## Common tasks

```sh
pnpm build               # build all projects
pnpm test                # unit tests for all projects (708 tests)
pnpm lint                # lint all projects
pnpm affected:test       # only test what changed vs. main
npx nx graph             # visualize the project dependency graph

# e2e (needs pnpm dev:web running, or set E2E_BASE_URL to point elsewhere):
npx playwright test
```

## Install & offline

Hobbygrid is an installable web app, so a chart can be read and stitched away
from Wi-Fi.

- **Install**: Chrome, Edge and Android show an **Install app** button in the
  header; on iPhone/iPad Safari a hint says _Share → Add to Home Screen_. The
  manifest is `apps/web/public/manifest.webmanifest`; the icons are generated
  by `node tools/pwa/generate-icons.mjs` (commit the PNGs it writes).
- **Service worker**: hand-written (`apps/web/src/app/core/pwa/sw/`), bundled
  by `tools/pwa/build-service-worker.mjs`, which `nx run web:build` runs after
  `ng build` to write `sw.js` with the list of built files to precache. It is
  only registered in production builds, over HTTPS or on localhost.
- **What is cached**: the app shell (every built file, cache-first, one cache
  per release, old ones deleted on activate) and `GET` responses for patterns
  and projects (network-first, last copy used offline or after 4 s).
  **Never cached**: `/api/auth/*`, `/api/users/*`, any `POST/PUT/PATCH/DELETE`,
  exports and downloads (`/api/exports/*`, `/api/storage/*`), signed or
  tokenised URLs, and other origins. Signing out deletes the pattern cache.
- **Saving offline**: a save made without a connection (e.g. stitches marked
  in Stitch mode) is kept in IndexedDB, shown when the pattern is reopened,
  and sent automatically when the browser is back online.
- **Updates**: a new release installs in the background; an _Update available
  — Reload_ toast switches to it when you choose.

Try it locally (the worker doesn't run under `ng serve`):

```sh
npx nx run web:serve-static          # production build on http://localhost:4521, /api -> :3000
npx nx run web:build && E2E_BASE_URL=http://localhost:4521 \
  npx playwright test e2e/installable-app.spec.ts   # install + offline checks in Chrome
```

## Repository layout

```
apps/web         Angular app: editor, converter, projects, palettes
apps/api          NestJS API: auth, projects, patterns, palettes, storage, conversion, imaging, export
services/ai       Optional Python FastAPI microservice for AI-assisted conversion steps
packages/types    Shared domain models + DTOs, imported by both apps
packages/color    Color math: sRGB<->Lab, CIEDE2000, quantization, DMC matching, symbol assignment, contrast
tools/            One-off repo scripts (e.g. regenerating the DMC dataset)
```

See PLAN.md §3 for the fuller annotated tree (as scaffolded in M0 - not
kept byte-for-byte current through every later milestone's new files, but
the module/feature layout it describes hasn't changed).

## Environment variables

See [.env.example](./.env.example) for the full list (database, Redis, JWT
secrets, CORS origin, local storage path, optional AI service URL).
`docker-compose.yml` sets these directly for containerized services;
`.env` is only read when running `apps/api` on the host.

Uploaded photos and exports are private. The API serves them at
`/api/storage/<key>` only through signed links that expire
(`?expires=<unix seconds>&sig=<HMAC-SHA256>`), handed out fresh in each API
response that needs one. Set `STORAGE_URL_SECRET` to a long random value
(`openssl rand -hex 32`) in production - the API refuses to start with
`NODE_ENV=production` and no secret - and keep it the same across every API
instance. `STORAGE_URL_TTL_SECONDS` sets how long a link lasts (default 900,
15 minutes).

Every API route is rate limited per IP address, in memory on each API
instance: 300 requests a minute by default, 10 a minute for login and
sign-up, 30 a minute for photo conversions, AI advice and exports, and 120 a
minute for the converter's photo check. Going over answers 429 with
`Retry-After`. Behind a reverse proxy, set `TRUST_PROXY` (for example `1`) so
limits apply to the real client rather than the proxy. Every response also
carries security headers (`nosniff`, no framing, `no-referrer`, a deny-all
CSP on JSON, HSTS over HTTPS).

Deleting a pattern deletes its exports (`exports/<patternId>/`) and the photo
it was converted from (`uploads/<userId>/...`), unless another pattern - e.g.
a duplicate - or a running conversion still uses that photo; deleting a
project does the same for all its patterns. Rows are deleted first, files
after: if storage fails, the request still succeeds and the error is logged.
Regenerating an export overwrites the previous files. A conversion keeps its
uploaded photo for as long as a pattern made from it exists; the photo of a
failed conversion is left for the orphan sweep. To delete files that no
record needs any more (e.g. from before deletes cleaned up), run from the
repo root:

```bash
pnpm nx run api:clean-orphaned-files                     # dry run: lists them
pnpm nx run api:clean-orphaned-files --args="--delete"   # deletes them
```

It skips files changed in the last hour (`--min-age-hours=N` to change that).

## Moderators and admins

Every account starts as `user`. `moderator` and `admin` accounts get a
**Moderation** link and the `/moderation` review queue (both roles can do
the same things there today). There is deliberately no API for changing a
role, so nobody can promote themselves. Grant one with SQL:

```sh
psql "$DATABASE_URL" -c "UPDATE users SET role = 'moderator' WHERE email = 'someone@example.com';"
# back to normal:  ... SET role = 'user' ...
```

Or, for bootstrapping the first admin, list addresses in `ADMIN_EMAILS`
(comma-separated). When the API starts it promotes those **existing**
accounts to admin; it never creates accounts, never promotes at sign-up or
sign-in (emails are not verified, so that would let anyone who registers a
listed address first become admin), and never demotes - removing an address
later leaves the account an admin until you change it with SQL. The role is
checked against the database on every moderation request, so a change
takes effect immediately; the web app picks it up on the next page load.

The queue lists reported patterns and, below them, reported comments. A
comment with 3 open reports is hidden until someone dismisses the reports
(it shows again) or removes it (hidden for good, kept for the audit trail).
Moderators and admins can also delete any comment from the pattern page.

## What's implemented

Everything in PLAN.md's milestone list (M0-M12) is built. How the code is
organised (and the rules lint enforces) is in [ARCHITECTURE.md](./ARCHITECTURE.md). Features:

- **Auth**: register/login/refresh with JWT access + refresh tokens, bcrypt
  password hashing, refresh-token revocation via a stored hash.
- **Projects & patterns**: full CRUD, ownership-checked on every mutation,
  grid stored as run-length-encoded rows so a blank 200×200 pattern doesn't
  cost 40,000 numbers. The projects page creates patterns (name/type/size/
  fabric-count-or-drill-size) and jumps straight into the editor, or starts
  the image converter for a project.
- **Pattern editor**: a canvas `grid-canvas` component driven by a
  framework-free `GridRenderingService` - paint/erase/fill (bucket)/pick
  (eyedropper) tools, five render modes (x-stitch/block/diamond/symbol/
  number, grid guides bold every 10 cells), zoom, undo/redo (per drag
  stroke, per fill, and for resizes), a palette panel with DMC thread
  search plus a custom color-picker, a live legend
  (stitch/drill counts per color), and a size readout (finished dimensions
  by Aida count or diamond drill size in mm). All state lives in a
  component-scoped `EditorStore`; the canvas component itself owns no
  business rules.
- **App pages** (M9): a home dashboard (landing page when signed out), a
  read-only printable pattern viewer, a template library of ten designs,
  calculators (fabric size, thread, drills, time), a thread stash, a
  multi-pattern shopping list that subtracts the stash, help, settings and a
  404 page. Patterns can be duplicated.
- **Pro drawing tools** (M8): line/box/oval shapes with live preview, mirror
  drawing (left/right, top/bottom, both), a 5x7 stitch font for lettering,
  flip/rotate, highlight/replace/delete colors, remove unused colors, a
  paint-by-number view (outlined regions, one number each), centre lines,
  crisp high-DPI rendering, a dark canvas theme, keyboard shortcuts, and an
  unsaved-changes guard.
- **Backstitch** (M11): draw outline lines corner to corner, with live
  preview, undo, and thread counted into the skeins; printed on the PDF/SVG
  charts.
- **Stitching mode** (M8): mark stitches done by click or drag, per-color
  and overall progress, saved with the pattern.
- **Shopping quantities**: skeins (cross-stitch) or drill bags (diamond) per
  color in the legend and the export CSV, from a documented thread model.
- **Photo advisor** (M12): before converting, a photo check scores how well
  the photo will stitch at your settings and says why - faces too small to
  recognise (built-in face detection, no extra service), blur, darkness,
  stretching, busy backgrounds - with one-click fixes such as "Crop to the
  face", and a preview of the pattern in real thread colors.
- **AI second opinion** (M12, optional): with the AI service running and
  `VISION_ADVISOR_ENABLED=1` + an Anthropic API key, the photo check offers
  "Ask AI for a second opinion" - Claude describes what will and won't
  survive as a pattern and what to change. Off by default (it sends the
  photo to Anthropic); see services/ai/README.md.
- **Photo prep** (M12): rotate, flip, crop, brightness, contrast and
  saturation in the converter; Auto-enhance and Clean up options.
- **Half and quarter stitches** (M12), and a **Tidy** panel in the editor
  (remove stray stitches, merge rare colors, merge small paint areas).
- **Image converter**: upload a PNG/JPG/WebP, pick type/size/color count,
  and a BullMQ worker resizes it (`sharp`), k-means quantizes it, nearest-
  DMC-matches and dedupes the resulting colors, assigns symbols, and builds
  the pattern - opening straight in the editor when done. Progress is
  tracked in Postgres and pushed over a WebSocket gateway; the frontend
  wizard polls (the API contract's documented fallback).
- **Diamond painting mode**: a distinct "gem" render mode in the editor,
  settable drill size (mm) driving the size readout's physical-size math,
  a legend that reads "Drills" instead of "Stitches" for diamond patterns.
- **Exports**: `POST /exports/:patternId` generates a tiled, printable PDF
  (row/col rulers, grid guides, a legend/materials page), a printable
  paint-by-number kit PDF (color reference, key, outlined numbered canvas), a standalone SVG
  chart, a PNG rasterized from it, and a CSV shopping list sorted by how
  much of each color you'll need - all downloadable from the editor.
- **Custom palettes**: a "My palettes" page to build a named palette from
  scratch with the color-picker, and browse/delete saved ones.
- **Color math** (`packages/color`): sRGB<->CIELAB conversion, CIEDE2000,
  k-means/median-cut quantization, nearest-DMC-color matching, a symbol
  alphabet, and a shared contrast-text-color helper - all unit-tested, and
  shared by both the frontend and the server-side chart renderer.
- **Optional AI service** (`services/ai`): FastAPI microservice for
  background removal (`rembg`) and upscale (Lanczos resampling - not a
  trained super-res model, see PLAN.md assumption #13). `apps/api` calls it
  through an `AiProvider` seam that resolves to a no-op `NullAiProvider`
  when `AI_SERVICE_URL` isn't set, so the app works fully with zero AI
  configuration either way.
- **Angular shell**: routing (with route-param → component-input binding),
  design tokens as CSS custom properties (dark-mode + reduced-motion
  aware), a signal-based `AuthStore`, HTTP interceptors, and a shared UI
  library (button, icon-button, segmented-toggle, slider, modal, toolbar,
  file-drop, badge, empty-state, progress, palette-swatch, palette-grid,
  color-picker, legend, size-readout), each with its own test.

**Known, documented scope cuts** (not bugs — deliberate boundaries, each
with a one-line reason): see PLAN.md assumptions #10-13. Briefly: pan is
native scroll; AI upscale is
classical resampling, not a trained model.

**Verification status**: the whole stack has actually been run, not just
hand-traced — full details and the specific bugs each pass caught are in
PLAN.md §7. In brief: `pnpm install`, `lint`, `test` (708 tests), and
production builds all pass across every project; both Playwright e2e flows
pass in a real browser; and the compiled API has been run directly against
a real PostgreSQL database over real HTTP (register, login, create a
project, confirmed via `psql` that it persisted) — this last part is worth
calling out because two real bugs meant the _compiled_ API had never
actually been executable before that pass, in dev or in Docker (see PLAN.md
§7's build-fix writeup). The Python AI service was independently verified
the same way: real venv, real `pytest` (7/7 passing), a real HTTP
image-upload/upscale round-trip. The one thing genuinely not exercised in
this environment is a real `docker build`/`docker compose up` (no Docker
CLI available here) — Option A above should work but hasn't had an actual
container boot to prove it.
