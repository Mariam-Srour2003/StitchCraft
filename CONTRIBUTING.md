# Contributing to Hobbygrid

## Branching

- `main` — always releasable.
- `develop` — integration branch; feature branches target this.
- `feature/<short-name>` — one branch per unit of work, branched from `develop`,
  merged back via pull request.

## Commits

Use short, imperative commit subjects (`Add DMC nearest-color matcher`, not
`Added` or `Adding`). Keep commits scoped to one logical change.

## Before opening a PR

```bash
pnpm nx affected -t lint test build
```

Only affected projects are checked, so this stays fast as the workspace grows.
CI runs the same command on every PR.

## Workspace conventions

- All new code is TypeScript in `strict` mode. No `any` without a comment
  explaining why it's unavoidable.
- Business/rendering logic belongs in a service (`GridRenderingService`,
  feature `*Store`), not in components — components stay thin
  input/output adapters.
- Shared contracts (domain models, DTOs) live in `packages/types` and are
  imported by both `apps/web` and `apps/api` — never duplicate a shape.
- Color math (space conversion, difference, quantization, matching) lives in
  `packages/color` and stays framework-free so it is trivially unit-testable.
- Respect Nx module boundaries (`pnpm nx graph` to visualize).
- In `apps/web`, follow the five layers in [ARCHITECTURE.md](./ARCHITECTURE.md):
  `domain/` (pure, no Angular), `core/`, `data-access/`, `shared/`,
  `features/`. Lint enforces them: no feature imports another feature, no
  `../` imports (use `@app/...`), and `domain/` stays framework-free.
- Order imports: packages, `@hobbygrid/*`, `@app/*`, then `./local`,
  with a blank line between groups.
- Per-pattern-type rules go in `domain/pattern/pattern-rules.ts`, not inline
  `type === 'diamond'` checks.
- Ask before destructive actions with `ConfirmService`, not `window.confirm`.

## Running things locally

See the root [README](./README.md) for `docker-compose` and per-app dev
commands.

## Adding a new craft

Hobbygrid supports a craft through three pieces. To propose one first, open a
"Propose a new craft" issue; it asks for everything below.

1. **A craft profile.** Everything that differs between crafts (what a cell
   is called, how the piece is sized, the default view, converter defaults,
   how the shopping list counts) lives in one `CraftProfile` per craft in
   [`packages/color/src/crafts/craft-profiles.ts`](./packages/color/src/crafts/craft-profiles.ts).
   Add the new type to `PatternType` in
   [`packages/types/src/models/pattern.model.ts`](./packages/types/src/models/pattern.model.ts)
   and to the `PatternType` enum in
   [`apps/api/prisma/schema.prisma`](./apps/api/prisma/schema.prisma) (then
   `pnpm prisma:migrate`), and add its profile. Screens and the API ask the
   profile instead of checking the type, so most of the app follows
   automatically. The spec next to it,
   [`craft-profiles.spec.ts`](./packages/color/src/crafts/craft-profiles.spec.ts),
   is a good place for the new craft's tests.
2. **A colour catalogue** (only if the craft has its own colours; otherwise
   use `palette: 'dmc'`). The fuse-bead lines are the example to copy:
   source CSVs in
   [`packages/color/src/beads/source/`](./packages/color/src/beads/source/)
   (see its [README](./packages/color/src/beads/source/README.md) for where
   they come from and their licence), turned into
   [`bead-catalogues.json`](./packages/color/src/beads/bead-catalogues.json)
   by [`tools/generate-bead-colors.js`](./tools/generate-bead-colors.js) with
   hex and precomputed CIELAB per colour. Only use colour data whose licence
   allows it, and say where it came from.
3. **Benchmark numbers.** [`apps/api/bench`](./apps/api/bench) runs the real
   conversion pipeline over a fixed image set and scores the results. Add a
   variant for the new craft to `VARIANTS` in
   [`conversion.bench.ts`](./apps/api/bench/conversion.bench.ts), run
   `pnpm nx run api:bench` (set `BENCH_PREVIEW=1` to also get PNGs in
   `apps/api/bench/out/`) and paste the numbers into your pull request.

## Good first issues

New here? Look for issues labelled
[`good first issue`](https://github.com/Mariam-Srour2003/Hobbygrid/labels/good%20first%20issue).
Adding a missing colour to a catalogue, improving a help text or adding a
test are all welcome first pull requests. If you're unsure where to start,
comment on the issue and ask; we're happy to point the way.
