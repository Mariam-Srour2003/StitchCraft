# Merging the open PRs

This guide comes from the `integration/all-open-prs` branch. That branch is
`develop` with every open PR merged in the order below (#35 and #51 left
out), plus a few small fix commits. It covers #14 to #58: the first round
(#14 to #43) is described PR by PR below, and the second round (#45 to #58)
has [its own section](#second-round-45-to-58). It shows that the PRs work together. It is a guide:
**do not merge the integration branch itself.** Merge the PRs one at a time
on GitHub, in this order, and resolve each one as described here.

## Results on the integration branch

| Check                                        | Result                                                                                                                                                           |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nx run-many -t lint test`                   | lint clean; tests: types 201, color 369, api 690, web 1,041 (2,301 in total, all pass) with every PR up to #58                                                   |
| `nx run web:build`                           | builds; one budget warning: `editor.component.scss` is 4.60 kB, 507 bytes over the 4.10 kB warning budget (the craft PRs keep adding to it)                      |
| `tsc --noEmit -p apps/api/tsconfig.app.json` | only the 8 errors you get without a generated Prisma client (see below)                                                                                          |
| `nx run api:bench`                           | passes (2 suites)                                                                                                                                                |
| Playwright e2e                               | all 6 pass, locally with Chrome 153 (including #43's installable-app suite against the production build) and in CI after the e2e fixes below                     |
| Migrations on PostgreSQL 16                  | every folder applies from scratch, in lexical order and in the recommended order (see Migration order); with #46, #55 and #56 all 12 apply, 13 crafts, 18 tables |

The 8 API `tsc` errors all come from `@prisma/client` with no client
generated (this sandbox cannot download the Prisma engines). `prisma generate`
makes them go away:

- `TS2305 ... has no exported member`: `ColorSet` (color-sets.mapper, new
  in #34), `ConversionJob`, `Palette`, `Pattern` (patterns.mapper,
  projects.mapper), `Project`, `User`
- `TS7006 Parameter 'p' implicitly has an 'any' type` (projects.mapper.ts:12),
  which follows from the missing `Pattern` type

## Merge order on GitHub

1. #14, #15, #16, #18, #19, #23, #24, #20: these merge cleanly.
2. #21, #22, #25, #26, #27, #28, #29, #30: small conflicts, mostly two
   helpers or imports added in the same place.
3. #31, #32: the conversion pipeline. #32 moves
   `apps/api/src/modules/imaging/build-grid-from-pixels.ts` into
   `packages/color/src/convert/build-grid.ts`.
4. #33, #34, #36, #37, #38, #39, #40, #41, #42: the craft PRs. Each one adds
   fields to `CraftProfile`, `PatternType`, `PatternMeta` and the conversion
   parameters, so each one conflicts with all the ones before it.
5. #43.
6. **Close #35** without merging. It is redundant with #24 (see below).

As a single list: **#14 → #15 → #16 → #18 → #19 → #23 → #24 → #20 → #21 →
#22 → #25 → #26 → #27 → #28 → #29 → #30 → #31 → #32 → #33 → #34 → #36 →
#37 → #38 → #39 → #40 → #41 → #42 → #43**; close #35. Then the second
round: **#52 → #45 → #46 → #47 → #48 → #49 → #50 → #53 → #54 → #55 → #56 →
#57 → #58**; close #51.

Stacked PRs: #38 and #39 target `feature/knitting-colourwork` (#33), and #42
targets `feature/offset-grids` (#37). After #33 or #37 is merged, change the
dependent PR's base to `develop` (or let GitHub retarget it when the head
branch is deleted). Do this before resolving its conflicts.

## How to resolve a PR quickly

In this order, the state of `develop` before each PR is exactly the
integration branch's state before that PR's merge commit. So every
resolution already exists as a commit. For a PR with conflicts:

```sh
git fetch origin
git switch <pr-branch>
git merge origin/develop            # stops with the conflicts listed below
git read-tree -u --reset <resolved tree commit from this guide>
./rename-migrations.sh              # only from #34 on; see Migration order
git commit                          # the merge commit, now resolved
git push
```

`git read-tree -u --reset <commit>` makes the index and working tree exactly
that commit's tree. That tree includes the follow-up fix commits listed for
the PR. This is only correct if `develop` is in the state described above: every
earlier PR merged in this order with these resolutions. Each PR section gives
the integration merge commit `M`. Before you resolve,
`git diff M^1 origin/develop -- . ':!apps/api/prisma/migrations'` should
print nothing. If it prints anything, resolve by hand using the notes below,
which say what each side keeps.

General rules used throughout:

- **Union, never pick a side**, for `CraftProfile` fields, `PatternType` /
  `PATTERN_TYPE_VALUES` / the Prisma enum, `PatternMeta`, `ConversionParams`,
  `AnalyzeImageParams`, the DTOs and the web `imageForm`. Every craft profile
  must define every required field, so a new craft gets the fields added by
  the PRs merged before it. An older craft gets the new PR's fields.
- **`cellAspect` on a profile is width / height** (#33's convention: knit
  20 sts x 28 rows is 1.4). `craftLattice()` turns it into the lattice's
  height / width. #37 had used height / width on the profile; it was
  converted.
- **#32 moved the conversion core into `packages/color/src/convert/`.** Later
  PRs that edit `apps/api/src/modules/imaging/build-grid-from-pixels.ts`
  (#34, #36, #38, #42) show a modify/delete conflict. Port their change into
  `packages/color/src/convert/build-grid.ts`, move their tests into
  `build-grid.spec.ts`, and keep the old files deleted.
- **#27 rewrote `build-chart-pdf.ts`** (A4/Letter `PaperSpec`, 12 pt cells,
  embedded DejaVu font, page overlap, `addPage`). Later PDF code written
  against the old LETTER/Helvetica file (#33, #37, #38, #39, #40, #42) is
  ported onto that structure. PDF text in tests is glyph ids, so the spec's
  `pdfText` decodes it through the font's ToUnicode CMap.
- Specs: both sides' tests kept.

## #35 is redundant

#35 (`fix/crop-e2e`) and #24 (`fix/e2e-in-ci`) fix the same flaky crop drag
in `e2e/convert-image-and-save.spec.ts` the same way
(`photo.scrollIntoViewIfNeeded()` before measuring). #24 also adds the
Playwright CI job and checks the viewport. After #24, #35 conflicts in that
file and adds only two extra assertions: the "Remove crop" button is visible,
and the crop box moves with ArrowRight. Close #35. If you want those two
checks, add them on top of #24 in a small follow-up.

## Migration order

Seven migration folders share two timestamps:

| PR  | Folder now                                                | Rename to                                                 |
| --- | --------------------------------------------------------- | --------------------------------------------------------- |
| #33 | `20261207120000_add_knit_colorwork_pattern_type`          | keep                                                      |
| #34 | `20261207120000_add_color_sets`                           | `20261207120100_add_color_sets`                           |
| #36 | `20261207120000_add_canvas_craft_pattern_types`           | `20261207120200_add_canvas_craft_pattern_types`           |
| #37 | `20261207120000_add_bead_weaving_pattern_type`            | `20261207120300_add_bead_weaving_pattern_type`            |
| #38 | `20261208120000_add_crochet_pattern_types`                | keep                                                      |
| #40 | `20261208120000_add_mosaic_and_pixel_quilt_pattern_types` | `20261208120100_add_mosaic_and_pixel_quilt_pattern_types` |
| #41 | `20261208120000_add_sharing_and_gallery`                  | `20261208120200_add_sharing_and_gallery`                  |

None of them depends on another. They add only `ALTER TYPE "PatternType" ADD
VALUE`, and new tables that reference `users`, `patterns` and `PatternType`
from `init`. So any order works. Both orders were tested on a fresh
PostgreSQL 16.15 cluster, each file in one transaction as `prisma migrate
deploy` runs it:

- **Lexical order (folders as they are now):** all 9 apply. `PatternType` =
  cross_stitch, color_by_number, diamond, fuse_bead, **bead_weaving,
  needlepoint, latch_hook, knit_colorwork**, crochet_c2c, crochet_tapestry,
  crochet_filet, mosaic, pixel_quilt. Tables: users, projects, patterns,
  palettes, conversion_jobs, color_sets, gallery_listings, pattern_reports.
  New enums GalleryLicence, ReportReason and ReportStatus are complete. A
  pattern row with each of the 13 types and a colour set insert fine.
- **Renamed order (table above):** all 9 apply. `PatternType` comes out in
  exactly `schema.prisma`'s order (… fuse_bead, knit_colorwork, needlepoint,
  latch_hook, bead_weaving, crochet_c2c, …).

The renames are recommended, not required. They make the history order match
the merge order and the enum order match `schema.prisma`. They also stop a
same-second tie from deciding the order on developers' databases. Each PR
renames its own folder (table above) before it is merged. With the
read-tree flow, earlier PRs' folders come back under their old names, so
run this from the repo root after every `read-tree` from #34 on. It renames
whichever old folders are present:

```sh
cd apps/api/prisma/migrations
for pair in \
  20261207120000_add_color_sets:20261207120100_add_color_sets \
  20261207120000_add_canvas_craft_pattern_types:20261207120200_add_canvas_craft_pattern_types \
  20261207120000_add_bead_weaving_pattern_type:20261207120300_add_bead_weaving_pattern_type \
  20261208120000_add_mosaic_and_pixel_quilt_pattern_types:20261208120100_add_mosaic_and_pixel_quilt_pattern_types \
  20261208120000_add_sharing_and_gallery:20261208120200_add_sharing_and_gallery
do old=${pair%%:*}; new=${pair##*:}; [ -d "$old" ] && git mv "$old" "$new"; done
cd -
```

Rename only migrations that have not been applied anywhere you care about.
Prisma records migrations by folder name. A database that already applied
`20261207120000_add_color_sets` would see `20261207120100_add_color_sets` as
new and fail on `CREATE TABLE "color_sets"`. For a local dev database, use
`prisma migrate reset`.

## Integration fixes (one per PR, already on the integration branch)

These are not merge conflicts: the PRs merge but then fail tests or behave
wrongly together. Each belongs in the named PR, after its merge from
`develop`. The read-tree flow includes them.

| Commit    | PR           | What                                                                                                                                                                                                       |
| --------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2b9e585` | #33          | knit profile gets `mirrorView` (#20) and `focusFacesByDefault` (#31); confetti overlay (#28) drawn with knit-shaped cells                                                                                  |
| `e497782` | #34          | knit profile gets `allowsCustomColors`; the live preview (#32) uses the chosen colour set; processor spec imports                                                                                          |
| `6d7cdee` | #37          | bead weaving next to knitting: cell-aspect tests, materials header 'DMC colour reference', palette note no longer says colour sets are coming                                                              |
| `2267d6b` | #38          | crochet tests list the canvas crafts and bead weaving; converter spec uses `craftOptions`                                                                                                                  |
| `6204d5e` | #40          | quilt cutting column keys on `sizing === 'quilt-square'` (needlepoint yarn is also sold by the yard); test lists; ligatures in the PDF text decoder                                                        |
| `cab6418` | #41          | gallery craft chips list every craft                                                                                                                                                                       |
| `eb686eb` | #42          | no square "board pages" PDF for a single hexagon or round pegboard (#21/#40 interaction)                                                                                                                   |
| `955c6f6` | #41 (or #24) | e2e: allow -0.5 px in #24's check that the photo's top is in view. The test passes at every step up to #40 and fails from #41 on (photo top at y = -0.5). Hardening #24 before merging it is just as good. |
| `f64ee75` | #42          | e2e: `getByLabel('Pegboard')` also matched #42's 'Pegboard shape' select (strict mode violation); the test picks the size select by name                                                                   |
| `b0deb39` | #43          | e2e: when the installable-app suite skips itself (no production build, as in CI), `afterAll` waited on `server?.close(resolve)` with no server and timed out after 30 s                                    |

The three e2e fixes come after the resolved tree commits. Cherry-pick them
in #41, #42 and #43 (see those sections). All three e2e problems only
show up once #24's Playwright CI job is on `develop`. The other PRs were
opened before it existed, so their own CI never ran the browser tests.

Semantic changes made inside merge commits, which a reviewer should know about:

- `ditherToPalette(pixels, w, h, labs, strength, toLab, transparent?, lattice?)`:
  #22's transparency mask stays the 7th argument and #42's lattice is the 8th.
- `latticePixels(buffer, w, h, lattice, options)` returns `{ pixels, transparent }`,
  as #22's `stitchPixels` does.
- `pixelToCell(..., mirrored = false, cellAspect = 1)`;
  `computeFinishedSize(type, w, h, unit, rowsPer10cm?, lattice?, groutMm = 0)`.
- `conversionOptions()` (#32) carries pixelArt, colorSet, cleanupMinRegionSize
  and twoLevel/filetThreshold. The API and the live preview both use it.
- `converter.defaultColorCount` is required (#40). Every profile sets it.
- `printsBoardPages` and `ExportService.boardPages` use
  `boardGuides === 'pegboard'` (not mosaics' tile sheets) and skip shaped
  boards.
- `build-craft-pages.ts` takes the paper (width, margin, addPage).
- #39's `chart-pdf-layout.ts` (+ spec) is dropped. Its LETTER/14 pt geometry
  now lives in `chartCellSize`/`chartCellsPerPage`/`chartPdfLayout` on #27's
  paper specs.
- `BeadSizing` was renamed `CraftSizing` (#40). `BeadSizing` is kept as an
  alias.

## Per PR: conflicts and resolution

The counts are conflicted files when the PR is merged after everything
before it in the order above. There are 262 conflicted files over 20 PRs.
The hardest are #37 (38 files), #40 (38), #38 (35), #42 (30), #33 (22), #36
(22), #31 (19) and #34 (18).

### #14 - feat(editor): warn about fuse beads that won't hold together

Merges cleanly at this point. No conflicts.

### #15 - chore: rename the project to Hobbygrid

Merges cleanly at this point. No conflicts.

### #16 - refactor: craft profiles - one definition per pattern type

Merges cleanly at this point. No conflicts.

### #18 - docs: document Node 20, matching CI and Docker

Merges cleanly at this point. No conflicts.

### #19 - docs: README badges, issue templates and contributor guides

Merges cleanly at this point. No conflicts.

### #23 - fix(converter): send the chosen bead line to the server

Merges cleanly at this point. No conflicts.

### #24 - test(e2e): fix the photo conversion test and run browser tests in CI

Merges cleanly at this point. No conflicts.

### #20 - feat(editor): mirror view for ironing fuse beads

Merges cleanly at this point. No conflicts.

### #21 - feat(export): one real-size PDF page per pegboard for fuse beads

Conflicted files (1):

<details><summary>file list</summary>

- `apps/web/src/app/domain/pattern/pattern-rules.ts`

</details>

Resolution:

- apps/web/src/app/domain/pattern/pattern-rules.ts: both added a helper after paintsRegions (hasMirrorView from #20, printsBoardPages from #21); kept both.

Integration merge commit `M` = `80aa13db76abac128be6e52472c6927832f81a28`. Resolved tree commit: `80aa13db76abac128be6e52472c6927832f81a28` (the merge itself).

### #22 - feat(converter): pixel-art mode and transparent backgrounds

Conflicted files (2):

<details><summary>file list</summary>

- `apps/web/src/app/data-access/conversions-api.service.spec.ts`
- `apps/web/src/app/data-access/conversions-api.service.ts`

</details>

Resolution:

- conversions-api.service.ts imageForm(): kept #23's beadCatalogueId append and added #22's pixelArt append.
- conversions-api.service.spec.ts (add/add with #23): kept #23's tests, added #22's params const and pixelArt tests in the same describe.

Integration merge commit `M` = `9c2600044e373862ffb78112803a5e6dd1f9c067`. Resolved tree commit: `9c2600044e373862ffb78112803a5e6dd1f9c067` (the merge itself).

### #25 - fix(security): serve stored files only through signed, expiring links

Conflicted files (5):

<details><summary>file list</summary>

- `apps/api/src/modules/export/export.controller.ts`
- `apps/api/src/modules/export/export.service.spec.ts`
- `apps/api/src/modules/export/export.service.ts`
- `apps/web/src/app/data-access/export-api.service.ts`
- `apps/web/src/app/features/editor/editor.component.spec.ts`

</details>

Resolution:

- export.controller.ts: import line unioned (Query, StreamableFile from #21); kept #21's GET :patternId/boards.pdf and #25's GET :patternId (links).
- export.service.ts: kept #21's fileSlug() and #25's exportKeys().
- export.service.spec.ts: kept #21's boardPages describe and #25's links describe.
- web export-api.service.ts: kept boardPages() (#21) and links() (#25).
- editor.component.spec.ts: exportApi mock has create, boardPages and links.

Integration merge commit `M` = `6241bacdf9502f7e025301ef67b8cf50b90c85eb`. Resolved tree commit: `6241bacdf9502f7e025301ef67b8cf50b90c85eb` (the merge itself).

### #26 - feat(beads): cross-brand substitutes and switching a pattern's bead brand

Conflicted files (2):

<details><summary>file list</summary>

- `apps/web/src/app/features/editor/editor.component.html`
- `apps/web/src/app/features/editor/editor.component.ts`

</details>

Resolution:

- editor.component.html: kept #21's board-pages modal and #26's switch-bead-brand modal one after the other.
- editor.component.ts: @hobbygrid/types import unioned (BoardPaper from #21, catalogueLabel from #26) plus #26's @hobbygrid/color import.

Integration merge commit `M` = `46dda94f09a00af890c7b9b93607f10f42ad5e50`. Resolved tree commit: `46dda94f09a00af890c7b9b93607f10f42ad5e50` (the merge itself).

### #27 - feat(export): A4 charts, real symbols and page overlap

Conflicted files (4):

<details><summary>file list</summary>

- `apps/api/src/modules/export/export.controller.ts`
- `apps/api/src/modules/export/export.service.ts`
- `apps/web/src/app/data-access/export-api.service.ts`
- `apps/web/src/app/features/editor/editor.component.ts`

</details>

Resolution:

- export.controller.ts: @nestjs/common import unioned (Body + Get/Query/StreamableFile); both DTO imports (BoardPagesQueryDto #21, CreateExportDto #27).
- export.service.ts: @hobbygrid/types import unioned (BoardPaper, ExportRequest) plus craftProfile import from #21.
- web export-api.service.ts: import unioned (BoardPaper, ExportRequest, PrintPaper); #27's create(patternId, paper) with #21 boardPages() and #25 links().
- editor.component.ts: types import unioned; kept #25's refresh timer + #21's board-page signals and #27's exportPaper signals; exportPattern() sends #27's paper and then calls #25's showExport() (which schedules link refresh) instead of setting exportResult directly.

Integration merge commit `M` = `059128cafa5a22bbe8e8da22cc4c4c0203eb2ca6`. Resolved tree commit: `059128cafa5a22bbe8e8da22cc4c4c0203eb2ca6` (the merge itself).

### #28 - feat(editor): confetti heat map

Conflicted files (6):

<details><summary>file list</summary>

- `apps/web/src/app/domain/pattern/pattern-rules.spec.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.ts`
- `apps/web/src/app/features/editor/editor.component.ts`
- `apps/web/src/app/shared/canvas/grid-canvas.spec.ts`
- `apps/web/src/app/shared/canvas/grid-render-math.spec.ts`
- `apps/web/src/app/shared/canvas/grid-rendering.service.spec.ts`

</details>

Resolution:

- pattern-rules.ts: kept hasMirrorView (#20), printsBoardPages (#21) and countsConfetti (#28).
- pattern-rules.spec.ts: kept all three tests; confetti test sits in the main describe.
- editor.component.ts: @hobbygrid/types import unioned (ConfettiBlock, confettiMap).
- grid-canvas.spec.ts / grid-rendering.service.spec.ts: kept #20's mirrored describes and #28's confetti describes.
- grid-render-math.spec.ts: import list unioned (mirrorColumn, mirrorPointX + confetti/theme names).

Integration merge commit `M` = `0b58f99169956cdb17f0b1fe1909a6848f1f1a10`. Resolved tree commit: `0b58f99169956cdb17f0b1fe1909a6848f1f1a10` (the merge itself).

### #29 - test(color): DMC data checks; newer DMC shades and Anchor skipped (no licensed source)

Merges cleanly at this point. No conflicts.

### #30 - fix(storage): delete stored photos and exports with their pattern or project

Conflicted files (2):

<details><summary>file list</summary>

- `apps/api/src/modules/export/export.service.spec.ts`
- `apps/api/src/modules/export/export.service.ts`

</details>

Resolution:

- export.service(.spec).ts: @nestjs/common imports unioned (BadRequestException from #21, Logger from #30); imports both storage-keys (#30) and build-board-pages-pdf (#21).
- export.service.ts: #30 moved exportKeys() to storage/storage-keys.ts, so the local copy (from #25) is dropped; #21's fileSlug() kept.

Integration merge commit `M` = `bb234d1a0f2bd47fb7f41475fb53f4db78bf77e4`. Resolved tree commit: `bb234d1a0f2bd47fb7f41475fb53f4db78bf77e4` (the merge itself).

### #31 - feat(converter): give faces more colours (subject weighting)

Conflicted files (19):

<details><summary>file list</summary>

- `apps/api/bench/conversion.bench.ts`
- `apps/api/src/modules/conversion/conversion.processor.spec.ts`
- `apps/api/src/modules/conversion/conversion.processor.ts`
- `apps/api/src/modules/conversion/conversion.service.spec.ts`
- `apps/api/src/modules/conversion/conversion.service.ts`
- `apps/api/src/modules/conversion/dto/analyze-image.dto.ts`
- `apps/api/src/modules/conversion/dto/conversion-dtos.spec.ts`
- `apps/api/src/modules/conversion/dto/create-conversion.dto.ts`
- `apps/api/src/modules/imaging/analyze-image.ts`
- `apps/api/src/modules/imaging/build-grid-from-pixels.spec.ts`
- `apps/api/src/modules/imaging/build-grid-from-pixels.ts`
- `apps/api/src/modules/imaging/imaging.service.spec.ts`
- `apps/api/src/modules/imaging/imaging.service.ts`
- `apps/web/src/app/data-access/conversions-api.service.spec.ts`
- `apps/web/src/app/data-access/conversions-api.service.ts`
- `apps/web/src/app/features/converter/converter.component.spec.ts`
- `apps/web/src/app/features/converter/converter.component.ts`
- `packages/types/src/dto/image-analysis.dto.ts`
- `packages/types/src/models/conversion.model.ts`

</details>

Resolution:

- Every param list (ConversionParams, AnalyzeImageParams, Create/AnalyzeImageDto, ConvertImageOptions, service/processor param passing, web imageForm): kept #22's pixelArt and added #31's subjectWeighting.
- imaging.service.ts: stitchPixels (#22 signature, returns {pixels, transparent}) runs in parallel with #31's findFaces; buildGridFromPixels gets transparent + subjects, effectiveCleanup/effectiveDither with pixelArt.
- analyze-image.ts: #31's findFacesInOriented feeds the trial conversion; trial conversion reads the original buffer (#22, keeps transparency) with subjects (#31); #22's spriteSize lookup kept.
- build-grid-from-pixels.ts: options have both transparent and subjects/subjectWeighting; effectiveCleanup (#22) and usesSubjectWeighting (#31) both kept; palette choice drops transparent pixels AND their subject weights before chooseThreads.
- bench/conversion.bench.ts: Variant has pixelArt and focusFaces; loop handles sprite size and faces together; HAMA_MIDI const reused.
- converter.component.ts: kept pixel-art signals/methods and #31's focusFaces signals/setFocusFaces; conversionParams sends both.
- Specs (processor, dtos, web conversions-api): add/add files - #22's tests kept, #31's tests appended in their own describe block; other specs keep both sides' describes.

Integration merge commit `M` = `794d30b5de480390c5f7f7a1242cab007a473a5f`. Resolved tree commit: `794d30b5de480390c5f7f7a1242cab007a473a5f` (the merge itself).

### #32 - Instant live preview in the converter (web worker, shared conversion core)

Conflicted files (6):

<details><summary>file list</summary>

- `apps/api/bench/conversion.bench.ts`
- `apps/api/src/modules/imaging/analyze-image.ts`
- `apps/api/src/modules/imaging/imaging.service.ts`
- `apps/web/src/app/features/converter/converter.component.ts`
- `packages/color/src/convert/build-grid.spec.ts`
- `packages/color/src/convert/build-grid.ts`

</details>

Resolution:

- #32 moves apps/api/src/modules/imaging/build-grid-from-pixels.ts to packages/color/src/convert/build-grid.ts (git follows the rename) - #22's and #31's changes now land in the package:
- build-grid.ts: kept effectiveCleanup (#22), usesSubjectWeighting (#31) and conversionOptions (#32); ConversionSettings gains pixelArt and conversionOptions applies effectiveCleanup/effectiveDither with it (so the API and the live preview both force blending/cleanup off for pixel art).
- subject-weights.ts (+spec) from #31 moved next to build-grid in packages/color/src/convert (build-grid imports it relatively) and exported from @hobbygrid/color.
- build-grid.spec.ts: imports unioned; @hobbygrid/color self-import replaced with relative ../match and ../space imports.
- imaging.service.ts: imports from @hobbygrid/color; buildGridFromPixels(..., { ...conversionOptions(opts, cells), transparent, subjects }).
- imaging.service.spec.ts: jest.mock of build-grid-from-pixels now mocks @hobbygrid/color.
- analyze-image.ts: helpers imported from @hobbygrid/color (+ detectSpriteSize, effectiveCleanup, usesSubjectWeighting); #31's face imports kept.
- bench/conversion.bench.ts: core from @hobbygrid/color, plus findSpriteSize (#22) and findFaces (#31).
- converter.component.ts: new photo resets focusFaces (#31) and clears the live preview (#32).

Integration merge commit `M` = `b6d250f7327b94d37e9768693ef3143ac6e3a6f9`. Resolved tree commit: `b6d250f7327b94d37e9768693ef3143ac6e3a6f9` (the merge itself).

### #33 - feat: knitting colourwork charts

Conflicted files (22):

<details><summary>file list</summary>

- `apps/api/src/modules/conversion/conversion.service.ts`
- `apps/api/src/modules/conversion/dto/analyze-image.dto.ts`
- `apps/api/src/modules/conversion/dto/conversion-dtos.spec.ts`
- `apps/api/src/modules/conversion/dto/create-conversion.dto.ts`
- `apps/api/src/modules/export/build-chart-pdf.spec.ts`
- `apps/api/src/modules/export/build-chart-pdf.ts`
- `apps/web/src/app/data-access/conversions-api.service.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.spec.ts`
- `apps/web/src/app/features/converter/converter.component.html`
- `apps/web/src/app/features/converter/converter.component.ts`
- `apps/web/src/app/features/editor/editor.component.html`
- `apps/web/src/app/features/editor/editor.component.ts`
- `apps/web/src/app/features/editor/editor.store.ts`
- `apps/web/src/app/features/pattern-view/pattern-view.component.spec.ts`
- `apps/web/src/app/features/pattern-view/pattern-view.component.ts`
- `apps/web/src/app/shared/canvas/grid-canvas.ts`
- `apps/web/src/app/shared/canvas/grid-render-math.spec.ts`
- `apps/web/src/app/shared/canvas/grid-render-math.ts`
- `apps/web/src/app/shared/canvas/grid-rendering.service.ts`
- `packages/color/src/crafts/craft-profiles.spec.ts`
- `packages/types/src/dto/image-analysis.dto.ts`
- `packages/types/src/models/conversion.model.ts`

</details>

Resolution:

- Conversion params everywhere (types, DTOs, service, web imageForm): kept pixelArt + subjectWeighting and added stitchGauge/rowGauge.
- build-chart-pdf.ts: #27 rewrote paging (A4/Letter PaperSpec, embedded font, addPage helper). #33's row-instructions page now uses addPage() and spec.width/height/margin instead of LETTER/PAGE_*; contrastTextColor import dropped (#27 removed its use).
- grid-rendering.service.ts: mirror (#20) and cellAspect (#33) combined: screenX/columnLeft now multiply by the cell width (cellBox(params).cw), every y uses ch.
- grid-render-math.ts: pixelToCell(px, py, cellSize, width, height, mirrored = false, cellAspect = 1); #33's spec calls pass false for mirrored.
- grid-canvas.ts: confetti inputs (#28) + cellAspect input (#33); render params carry mirror and cellAspect; pointer mapping uses cellWidth and mirror.
- converter: live preview (#32) kept, the server-preview fallback img gets #33's aspect-ratio; pixel-art + gauge signals; conversionParams sends pixelArt, subjectWeighting and gauge.
- editor: union of imports, PRINT_PAPER/KNIT_METHOD options, confetti methods + knit settings methods; canvas gets confettiOverlay, focusArea and cellAspect; store save keeps beadCatalogueId and knit settings.
- pattern-view: mirrored signal + knitMethod signal; specs keep both.
- craft-profiles.spec / pattern-rules.spec / build-chart-pdf.spec / dto spec: both sides' tests kept.

Follow-up fix needed in this PR (integration commit `2b9e585`, "fix(integration): knitting profile fields and knit-shaped confetti overlay"):

> Belongs to #33 (knitting colourwork) when merged after #20, #28 and #31:
>
> - craft-profiles.ts: knit_colorwork gains mirrorView: false (#20) and
>   converter.focusFacesByDefault: true (#31), both required CraftProfile fields.
> - Confetti heat map (#28) drew square cells; knit cells are wider than tall
>   (#33). ConfettiRenderParams takes cellAspect, renderConfetti uses the cell
>   width/height, the confetti canvas is sized with cellAspect and
>   scrollToCell uses the cell width.

Migration: keep `20261207120000_add_knit_colorwork_pattern_type` (first of the 2026-12-07 group).

Integration merge commit `M` = `337d589462f46af9281b5a31023c97bf2dd2d806`. Resolved tree commit: `2b9e585c56ddbe908580346d2960a0aae6105e39` (the merge plus this PR's fix commit).

### #34 - feat: your own colour sets, usable in conversion

Conflicted files (18):

<details><summary>file list</summary>

- `apps/api/src/modules/conversion/conversion.processor.spec.ts`
- `apps/api/src/modules/conversion/conversion.service.spec.ts`
- `apps/api/src/modules/conversion/conversion.service.ts`
- `apps/api/src/modules/conversion/dto/analyze-image.dto.ts`
- `apps/api/src/modules/conversion/dto/create-conversion.dto.ts`
- `apps/api/src/modules/imaging/analyze-image.ts`
- `apps/api/src/modules/imaging/build-grid-from-pixels.spec.ts`
- `apps/api/src/modules/imaging/imaging.service.ts`
- `apps/web/src/app/data-access/conversions-api.service.spec.ts`
- `apps/web/src/app/data-access/conversions-api.service.ts`
- `apps/web/src/app/features/converter/converter.component.html`
- `apps/web/src/app/features/converter/converter.component.spec.ts`
- `apps/web/src/app/features/converter/converter.component.ts`
- `apps/web/src/app/features/pattern-view/pattern-view.component.ts`
- `packages/color/src/crafts/craft-profiles.spec.ts`
- `packages/color/src/crafts/craft-profiles.ts`
- `packages/types/src/dto/image-analysis.dto.ts`
- `packages/types/src/models/conversion.model.ts`

</details>

Resolution:

- Conversion params (types, DTOs, service): kept pixelArt/subjectWeighting/gauge and added colorSetId; DTO class-validator imports unioned (IsNumber + IsUUID).
- web imageForm: #34 rewrote the beadCatalogueId append as a truthy check (its own copy of the #23 fix); kept the single #23 append and added colorSetId.
- craft-profiles.ts: interface has #33's knitting fields and #34's allowsCustomColors; each profile has both. (knit_colorwork gets allowsCustomColors in the follow-up fix commit.)
- #32 moved build-grid-from-pixels.spec.ts to packages/color: #34's 'with the user's own colour set' tests were moved into packages/color/src/convert/build-grid.spec.ts (colorSetCatalogue imported relatively); old file removed.
- packages/color build-grid.ts: ConversionSettings gains colorSet and conversionOptions passes it to conversionCatalogue (#34 added the colorSet param there; #32's conversionOptions is what imaging.service now uses).
- imaging.service.ts: kept #32's conversionOptions(opts) (opts carries colorSet).
- analyze-image.ts: trial conversion keeps buffer/subjects (#22/#31) and gets colorSet (#34).
- converter: kept knitting gauge UI and the colour-set picker; constructor starts the live preview and loads colour sets; setGauge and setColorSet both kept; conversionParams sends colorSetId too.
- converter.component.spec.ts: live preview describe and colour sets describe both kept; liveComponent's TestBed also provides ColorSetsApiService.
- pattern-view.ts: mirrored + knitMethod + colorSetMessage signals.
- specs (processor add/add, service, web api, craft-profiles): both sides kept.

Follow-up fix needed in this PR (integration commit `e497782`, "fix(integration): colour sets for knitting and in the live preview"):

> Belongs to #34 (custom palettes) when merged after #32 and #33:
>
> - craft-profiles.ts: knit_colorwork gains allowsCustomColors: true (#34's
>   required field; its spec expects every craft to allow colour sets).
> - Live preview (#32) ignored the chosen colour set and previewed DMC/bead
>   colours. The preview job now carries the set resolved to colours
>   (colorSetCatalogue), the worker passes it to conversionOptions, and a
>   handler test covers it.
> - conversion.processor.spec.ts: #31's and #34's tests both construct the
>   processor; one value import of ImagingService (the merged header had a
>   type-only import shadowing it).

Migration: rename `20261207120000_add_color_sets` to `20261207120100_add_color_sets` (see Migration order).

Integration merge commit `M` = `e6282fb552c16a19756810adb6640f1ec9fb879d`. Resolved tree commit: `e4977822bb4a7b0ad77286d4a33e0ab1e50ec688` (the merge plus this PR's fix commit).

### #36 - feat: needlepoint and latch hook crafts

Conflicted files (22):

<details><summary>file list</summary>

- `apps/api/bench/conversion.bench.ts`
- `apps/api/prisma/schema.prisma`
- `apps/api/src/modules/export/build-materials-list.ts`
- `apps/api/src/modules/imaging/analyze-image.ts`
- `apps/api/src/modules/imaging/build-grid-from-pixels.spec.ts`
- `apps/api/src/modules/imaging/build-grid-from-pixels.ts`
- `apps/api/src/modules/imaging/imaging.service.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.spec.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.ts`
- `apps/web/src/app/features/converter/converter.component.spec.ts`
- `apps/web/src/app/features/converter/converter.component.ts`
- `apps/web/src/app/features/projects/projects-list.component.html`
- `apps/web/src/app/features/projects/projects-list.component.spec.ts`
- `apps/web/src/app/features/projects/projects-list.component.ts`
- `apps/web/src/app/features/shopping/shopping-list.spec.ts`
- `apps/web/src/app/features/shopping/shopping-list.ts`
- `apps/web/src/app/features/shopping/shopping.component.ts`
- `apps/web/src/app/shared/canvas/grid-rendering.service.spec.ts`
- `apps/web/src/app/shared/ui/size-readout/size-math.ts`
- `packages/color/src/crafts/craft-profiles.spec.ts`
- `packages/color/src/crafts/craft-profiles.ts`
- `packages/types/src/models/pattern.model.ts`

</details>

Resolution:

- PatternType (types) and Prisma enum: union - knit_colorwork (#33) plus needlepoint, latch_hook (#36).
- PatternMeta: knitting fields and meshCount both kept.
- craft-profiles.ts: sizing union adds 'gauge' and 'canvas-mesh'; interface keeps canvas, colourNote (#36) and paletteNote/defaultGauge/cellAspect/rowInstructions/colorworkChecks (#33), allowsCustomColors (#34); converter keeps focusFacesByDefault (#31) and adds defaultColorCount/cleanupMinRegion; shopping group/unit unions (yarns + canvas-yarn/rug-yarn, 'yard'), columnLabel MaterialColumnLabel. needlepoint/latch_hook get every field the others have: mirrorView false, focusFacesByDefault true, paletteNote null (they use #36's colourNote; #33's spec says only knitting has a paletteNote), defaultGauge null, cellAspect 1, rowInstructions false, colorworkChecks null, allowsCustomColors true.
- build-grid-from-pixels.ts (modify/delete, #32 moved it): #36's cleanupMinRegionSize() added to packages/color build-grid.ts; conversionOptions now uses it (paint-by-number areas and latch-hook specks, both scaled for a smaller preview grid); #36's spec tests moved to the package spec; old files deleted.
- imaging.service.ts / analyze-image.ts: keep HEAD (#32 conversionOptions); analyze-image imports cleanupMinRegionSize from @hobbygrid/color.
- bench: imports from @hobbygrid/color incl. cleanupMinRegionSize/defaultColorCount; Variant has pixelArt, focusFaces and colors; requested = variant.colors ?? COLORS.
- pattern-rules.ts: physicalUnit handles 'gauge' and 'canvas-mesh'; sizingMeta(type, sizing, beads, knit) returns gauge or meshCount.
- size-math.ts: gauge branch (cm) kept before the per-inch (fabric/canvas) vs mm branch.
- projects-list: gauge inputs and canvas-mesh select both; form has gauge controls and meshCount; createPattern passes both.
- shopping-list.ts: groups yarns + canvas-yarn + rug-yarn; needed = yards / latch-hook packs; owned threads exclude colour-set colours (#34).
- shopping.component.ts: @hobbygrid/color import unioned (LATCH_HOOK_PIECES_PER_PACK).
- converter.ts: colorSetCatalogue + defaultColorCount imports; colourNote + colorCountChosen; setTargetType syncs height (knitting) and resets colour count (latch hook).
- materials list doc comment merged; specs keep both sides.

Migration: rename `20261207120000_add_canvas_craft_pattern_types` to `20261207120200_add_canvas_craft_pattern_types`.

Integration merge commit `M` = `754b2e9748f04f9f807de58d9f04d3043a70b439`. Resolved tree commit: `754b2e9748f04f9f807de58d9f04d3043a70b439` (the merge itself).

### #37 - feat: bead weaving on peyote and brick grids

Conflicted files (38):

<details><summary>file list</summary>

- `apps/api/prisma/schema.prisma`
- `apps/api/src/modules/conversion/conversion.processor.ts`
- `apps/api/src/modules/conversion/conversion.service.ts`
- `apps/api/src/modules/conversion/dto/analyze-image.dto.ts`
- `apps/api/src/modules/conversion/dto/create-conversion.dto.ts`
- `apps/api/src/modules/export/build-chart-pdf.spec.ts`
- `apps/api/src/modules/export/build-chart-pdf.ts`
- `apps/api/src/modules/imaging/analyze-image.ts`
- `apps/api/src/modules/imaging/imaging.service.ts`
- `apps/api/src/modules/imaging/stitch-pixels.spec.ts`
- `apps/web/src/app/data-access/conversions-api.service.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.spec.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.ts`
- `apps/web/src/app/features/converter/converter.component.spec.ts`
- `apps/web/src/app/features/converter/converter.component.ts`
- `apps/web/src/app/features/editor/editor.component.html`
- `apps/web/src/app/features/editor/editor.component.ts`
- `apps/web/src/app/features/pattern-view/pattern-view.component.html`
- `apps/web/src/app/features/pattern-view/pattern-view.component.spec.ts`
- `apps/web/src/app/features/pattern-view/pattern-view.component.ts`
- `apps/web/src/app/features/projects/projects-list.component.html`
- `apps/web/src/app/features/projects/projects-list.component.ts`
- `apps/web/src/app/features/shopping/shopping-list.ts`
- `apps/web/src/app/shared/canvas/grid-canvas.spec.ts`
- `apps/web/src/app/shared/canvas/grid-canvas.ts`
- `apps/web/src/app/shared/canvas/grid-render-math.spec.ts`
- `apps/web/src/app/shared/canvas/grid-rendering.service.spec.ts`
- `apps/web/src/app/shared/canvas/grid-rendering.service.ts`
- `apps/web/src/app/shared/ui/size-readout/size-math.spec.ts`
- `apps/web/src/app/shared/ui/size-readout/size-math.ts`
- `apps/web/src/app/shared/ui/size-readout/size-readout.ts`
- `packages/color/src/crafts/craft-profiles.spec.ts`
- `packages/color/src/crafts/craft-profiles.ts`
- `packages/color/src/materials/materials.spec.ts`
- `packages/color/src/materials/materials.ts`
- `packages/types/src/dto/image-analysis.dto.ts`
- `packages/types/src/models/conversion.model.ts`
- `packages/types/src/models/pattern.model.ts`

</details>

Resolution:

- Largest merge: #37 (bead weaving on peyote/brick lattices) against #20, #22, #27, #28, #31-#36.
- PatternType / Prisma enum / PATTERN_TYPE_VALUES: + bead_weaving after latch_hook. PatternMeta and conversion params: + beadStitch next to the knitting, mesh and colour-set fields. DTOs: beadStitch gets its own @IsOptional() (the shared decorator line belonged to the previous field).
- craft-profiles.ts: sizing union + 'seed-bead'; seedBead/stitches/CraftStitch/DELICA_11 added; shopping group + 'seedBeads', unit + 'gram', MaterialColumnLabel + 'Grams', perUnit/spareFraction; CraftView + 'seed-bead'. SEMANTIC CLASH: #33 defined profile.cellAspect as width/height (knit 1.4), #37 as height/width (Delica 1.6/1.3). Kept #33's convention for the profile (bead_weaving.cellAspect = 1.3/1.6) and craftLattice converts to the lattice's height/width (1 / profile.cellAspect, turned stitch uses it directly), so lattices and #37's renderers are unchanged. paletteNote: #33's string|null field reused for #37's seed-bead note (one field, one pattern-rules paletteNote()). bead_weaving gets every other field (mirrorView, focusFacesByDefault, allowsCustomColors, defaultGauge, rowInstructions, colorworkChecks). Duplicate cellAspect key in cross_stitch removed.
- materials.ts: estimateMaterial handles canvas-yarn, rug-yarn and gram units; seedBeadGrams next to the needlepoint/latch-hook helpers.
- build-chart-pdf.ts: #37 wrote a separate LETTER/Helvetica bead-chart path against the pre-#27 file. Ported into #27's PaperSpec + DejaVu structure: drawBeadTilePages/drawBeadTilePage/drawWordChart take the PaperSpec and the addPage helper, numbers use symbolInk, legend shows grams via estimateMaterial. build-chart-pdf.spec.ts: #37's pdfText helper now decodes glyph codes through the embedded font's ToUnicode CMap (text in #27's PDFs is glyph ids, not latin1).
- stitch-pixels.ts: #37's latticePixels now takes StitchPixelsOptions and returns {pixels, transparent} like #22's stitchPixels; the transparency mask is sampled on the lattice too. imaging.service/analyze-image use latticePixels with pixelArt/enhance, plus #31 faces, #34 colour set, #32 conversionOptions.
- stitch-pixels.spec.ts (add/add): #22's tests kept, #37's in their own describe, destructuring .pixels.
- web pattern-rules.ts: imports unioned; RenderMode has 'pile' and 'seed-bead'; physicalUnit handles gauge, canvas-mesh and seed-bead; BeadSizing has meshCount and beadStitch; sizingMeta handles all; #33's duplicate paletteNote() removed.
- grid-canvas.ts: keeps mirror + cellAspect (+confetti) inputs and adds lattice. Canvas size: latticeCanvasSize for staggered lattices, width x cellWidth otherwise; pointer: latticePixelToCell for staggered, pixelToCell(mirror, cellAspect) otherwise; render params carry mirror, cellAspect and lattice.
- grid-rendering.service.ts: staggered lattice short-circuits renderAll/renderCell first, then the mirror + cellAspect square path.
- size-math: computeFinishedSize(type, w, h, unit, rowsPer10cm?, lattice?) - gauge branch, then per-inch (fabric/canvas) or mm via latticeExtent; #37's spec call passes null for rowsPer10cm. size-readout has rowGauge and lattice inputs.
- converter.ts: stitch picker + lattice; keep-proportions uses latticeHeightFor/latticeWidthFor for staggered lattices and #33's rowsForWidth/widthForRows otherwise; setBeadStitch added; params send beadStitch; duplicate paletteNote computed removed.
- editor/pattern-view: grid canvas and size readout get both cellAspect/rowGauge and lattice; view modes include pile and seed-bead (filtered by renderModesFor); one paletteNote note in the editor palette panel.
- projects-list: seed-bead stitch select next to gauge and canvas-mesh; form has all controls; sizingMeta gets meshCount and beadStitch.
- shopping-list: seed beads (grams) next to yarns, canvas yarn and rug yarn.
- Specs: both sides kept everywhere.

Follow-up fix needed in this PR (integration commit `6d7cdee`, "fix(integration): bead weaving next to knitting - cell aspect tests and notes"):

> Belongs to #37 (offset grids) when merged after #33 (knitting) and #34 (colour sets):
>
> - craft-profiles.spec.ts: #33's test assumed only knitting has non-square
>   cells and a palette note, #37's that only bead weaving is non-square. Split
>   into: only knitting has gauge/row instructions/colourwork checks; only
>   knitting and bead weaving have non-square cells and a palette note. Bead
>   weaving's profile cellAspect is now width/height (1.3/1.6) like knitting's,
>   and the knitting lattice is unstaggered with height/width 20/28.
> - build-materials-list.spec.ts: bead weaving has a paletteNote, so #33's
>   header rule makes the code column 'DMC colour reference' (as for
>   knitting); test updated.
> - bead_weaving paletteNote no longer says custom colour sets are 'on the
>   way' - #34 adds them.

Migration: rename `20261207120000_add_bead_weaving_pattern_type` to `20261207120300_add_bead_weaving_pattern_type`.

Integration merge commit `M` = `98e21278384bee2ad73100cf82447e074b27298e`. Resolved tree commit: `6d7cdeeb47d3770e96a26e88f847e1a50704a24e` (the merge plus this PR's fix commit).

### #38 - feat: crochet colourwork (C2C, tapestry, filet)

Conflicted files (35):

<details><summary>file list</summary>

- `apps/api/prisma/schema.prisma`
- `apps/api/src/modules/conversion/conversion.processor.ts`
- `apps/api/src/modules/conversion/conversion.service.ts`
- `apps/api/src/modules/conversion/dto/analyze-image.dto.ts`
- `apps/api/src/modules/conversion/dto/conversion-dtos.spec.ts`
- `apps/api/src/modules/conversion/dto/create-conversion.dto.ts`
- `apps/api/src/modules/export/build-chart-pdf.spec.ts`
- `apps/api/src/modules/export/build-chart-pdf.ts`
- `apps/api/src/modules/imaging/analyze-image.spec.ts`
- `apps/api/src/modules/imaging/analyze-image.ts`
- `apps/api/src/modules/imaging/build-grid-from-pixels.spec.ts`
- `apps/api/src/modules/imaging/build-grid-from-pixels.ts`
- `apps/api/src/modules/imaging/imaging.service.ts`
- `apps/web/src/app/data-access/conversions-api.service.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.spec.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.ts`
- `apps/web/src/app/features/converter/converter.component.html`
- `apps/web/src/app/features/converter/converter.component.spec.ts`
- `apps/web/src/app/features/converter/converter.component.ts`
- `apps/web/src/app/features/editor/editor.component.ts`
- `apps/web/src/app/features/pattern-view/pattern-view.component.html`
- `apps/web/src/app/features/pattern-view/pattern-view.component.ts`
- `apps/web/src/app/features/projects/projects-list.component.html`
- `apps/web/src/app/features/projects/projects-list.component.spec.ts`
- `apps/web/src/app/features/projects/projects-list.component.ts`
- `apps/web/src/app/features/shopping/shopping-list.spec.ts`
- `apps/web/src/app/features/shopping/shopping-list.ts`
- `apps/web/src/app/shared/canvas/grid-canvas.ts`
- `apps/web/src/app/shared/canvas/grid-rendering.service.spec.ts`
- `apps/web/src/app/shared/canvas/grid-rendering.service.ts`
- `packages/color/src/crafts/craft-profiles.spec.ts`
- `packages/color/src/crafts/craft-profiles.ts`
- `packages/types/src/dto/image-analysis.dto.ts`
- `packages/types/src/models/conversion.model.ts`
- `packages/types/src/models/pattern.model.ts`

</details>

Resolution:

- #38 is stacked on #33; conflicts are #38's additions against everything merged since.
- PatternType / Prisma enum / PATTERN_TYPE_VALUES: + crochet_c2c, crochet_tapestry, crochet_filet after bead_weaving. Conversion params/DTOs/service/processor/web imageForm: + filetThreshold next to colorSetId, beadStitch, pixelArt, subjectWeighting.
- craft-profiles.ts: interface unions - CellNoun type (+ 'Knots'), family, verb, gaugeLabels, instructions (replaces #33's rowInstructions), colorworkChecks with nullable maxFloat, tooManyColorsAdvice, colorLimit, converter.twoLevel, shopping.countLabel, CraftView + 'filet' - alongside canvas/seedBead/stitches/colourNote/allowsCustomColors/mirrorView/focusFacesByDefault/defaultColorCount/cleanupMinRegion/perUnit/spareFraction. Crochet profiles get mirrorView false, focusFacesByDefault true, allowsCustomColors true; needlepoint/latch_hook/bead_weaving get family null, verb (stitch/place/stitch), gaugeLabels null, instructions null, tooManyColorsAdvice null, colorLimit null, twoLevel null, countLabel (stitches/knots/beads).
- build-grid-from-pixels.ts (modify/delete, #32 moved it): #38's twoLevel option, twoLevelOptions() and buildTwoLevelGrid() ported to packages/color/src/convert/build-grid.ts; conversionOptions passes twoLevel from settings.filetThreshold, so the API and the live preview both convert filet in two levels. #38's tests moved to the package spec.
- imaging.service/analyze-image: keep HEAD (conversionOptions, latticePixels, faces, colour set) plus twoLevel in the trial conversion and #38's previewPalette.
- build-chart-pdf.ts: #38's filet mesh drawing merged into #27's overlap-aware tile loop; drawRowInstructions rewritten on #38's writtenInstructions() with #27's PaperSpec/addPage; pdfText() kept (arrows spelled out). Spec: imports both helpers (#38's pdfText exported as pdfSafeText in the spec, #37's PDF text extractor kept).
- web pattern-rules: craftChoices import; cellNoun returns CellNoun.
- converter: crochet style toggle and bead stitch picker both; filet cut-off replaces the colour slider for two-level crafts; colourNote after it; the duplicate paletteNote inside the stitch block removed (#33's note already shows).
- editor/pattern-view: union of imports and signals (gaugeText, colorLimitWarning, showRowNumbers; one paletteNote); grid canvas gets lattice and cellLabels; unused hasRowInstructions/CraftProfile/PATTERN_TYPES imports dropped.
- projects-list: style-aware gauge (#38's 'Worked' select only for crafts in rounds) plus canvas-mesh and seed-bead branches; both type-change subscriptions (mesh default, gauge default).
- shopping-list: amounts (#38) + yards comment; bead catalogue id kept.
- grid-canvas / grid-rendering: CellArea + CellLabel; lattice + cellLabels inputs; renderConfetti and drawCellLabels both.
- conversion-dtos.spec: rebuilt from HEAD with #38's filet cut-off and crochet gaugeMeta tests inside the '#33 knitting gauge' block. Other specs keep both sides.

Follow-up fix needed in this PR (integration commit `2267d6b`, "fix(integration): crochet next to canvas crafts and bead weaving - tests"):

> Belongs to #38 (crochet) when merged after #36 (needlepoint, latch hook) and #37 (bead weaving):
>
> - craft-profiles.spec.ts: #38's tests listed the crafts by hand (craft
>   choices, non-square cells, 'no palette note outside yarn crafts'); the
>   lists now include needlepoint, latch hook and bead weaving. The #36/#37
>   shopping expectations include #38's countLabel. The lattice test treats
>   tapestry crochet like knitting (wider than tall, unstaggered).
> - converter.component.spec.ts: #36's test read targetTypeOptions, which #38
>   replaced with craftOptions (one choice per craft family).

Stacked on #33: after #33 is merged, change this PR's base to `develop`. Migration: keep `20261208120000_add_crochet_pattern_types`.

Integration merge commit `M` = `03073abb4d8bbf01390300ec197c17a4fb498422`. Resolved tree commit: `2267d6bd408dfd48d6279abf601fc6b682648391` (the merge plus this PR's fix commit).

### #39 - feat(export): gauge-shaped cells in knitting chart PDFs

Conflicted files (3):

<details><summary>file list</summary>

- `apps/api/src/modules/export/build-chart-pdf.spec.ts`
- `apps/api/src/modules/export/build-chart-pdf.ts`
- `packages/color/src/index.ts`

</details>

Resolution:

- #39 is stacked on #33 and rewrites the chart PDF for gauge-shaped (non-square) knit cells - against the pre-#27 LETTER/14 pt/Helvetica file, as its own chart-pdf-layout.ts.
- build-chart-pdf.ts: #39's intent ported onto #27's structure (paper sizes, embedded font, page overlap) as it stands after #33/#37/#38: chartCellSize(cellAspect) gives 12 pt on the shorter side and stretches the other; chartCellsPerPage(paper, cellAspect) fits the cells to the paper; drawTilePage/drawPartialStitches/drawBackstitches use the cell width (x) and height (y); symbols sit in a centred square. #39's exported chartPdfLayout(pattern, paper = 'a4') and finishedSizeNote() are kept (layout now reports #27's geometry; tile counts come from planChartPages), and the legend shows the finished-size note.
- chart-pdf-layout.ts and its spec (new in #39) are dropped: their LETTER/14 pt constants contradict #27's paper specs, and the geometry they computed now lives in chartCellSize/chartCellsPerPage/chartPdfLayout.
- build-chart-pdf.spec.ts: HEAD's spec plus #39's 'cell shape' tests rewritten for #27's layout (12 pt cells, A4 cells per page, 16.8 x 12 pt knit cells).
- packages/color index: exports both crafts/written-instructions (#38) and crafts/gauge (#39). #39's move of gaugeFor/cellAspectFor into @hobbygrid/color (re-exported from pattern-rules) applied cleanly.

Stacked on #33: after #33 is merged, change this PR's base to `develop`.

Integration merge commit `M` = `812dad048ffb634867344f4e1e14a2ee49ddf240`. Resolved tree commit: `812dad048ffb634867344f4e1e14a2ee49ddf240` (the merge itself).

### #40 - feat: tile mosaics and pixel quilts

Conflicted files (38):

<details><summary>file list</summary>

- `apps/api/prisma/schema.prisma`
- `apps/api/src/modules/conversion/conversion.processor.ts`
- `apps/api/src/modules/conversion/conversion.service.spec.ts`
- `apps/api/src/modules/conversion/conversion.service.ts`
- `apps/api/src/modules/conversion/dto/create-conversion.dto.ts`
- `apps/api/src/modules/export/build-chart-pdf.spec.ts`
- `apps/api/src/modules/export/build-chart-pdf.ts`
- `apps/api/src/modules/export/build-materials-list.spec.ts`
- `apps/api/src/modules/export/build-materials-list.ts`
- `apps/web/src/app/data-access/conversions-api.service.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.spec.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.ts`
- `apps/web/src/app/features/converter/converter.component.html`
- `apps/web/src/app/features/converter/converter.component.ts`
- `apps/web/src/app/features/editor/editor.component.html`
- `apps/web/src/app/features/editor/editor.component.ts`
- `apps/web/src/app/features/pattern-view/pattern-view.component.html`
- `apps/web/src/app/features/pattern-view/pattern-view.component.spec.ts`
- `apps/web/src/app/features/pattern-view/pattern-view.component.ts`
- `apps/web/src/app/features/projects/projects-list.component.html`
- `apps/web/src/app/features/projects/projects-list.component.spec.ts`
- `apps/web/src/app/features/projects/projects-list.component.ts`
- `apps/web/src/app/features/shopping/shopping-list.spec.ts`
- `apps/web/src/app/features/shopping/shopping-list.ts`
- `apps/web/src/app/features/shopping/shopping.component.ts`
- `apps/web/src/app/shared/canvas/grid-canvas.ts`
- `apps/web/src/app/shared/canvas/grid-rendering.service.ts`
- `apps/web/src/app/shared/ui/size-readout/size-math.spec.ts`
- `apps/web/src/app/shared/ui/size-readout/size-math.ts`
- `apps/web/src/app/shared/ui/size-readout/size-readout.spec.ts`
- `apps/web/src/app/shared/ui/size-readout/size-readout.ts`
- `packages/color/src/crafts/craft-profiles.spec.ts`
- `packages/color/src/crafts/craft-profiles.ts`
- `packages/color/src/index.ts`
- `packages/color/src/materials/materials.spec.ts`
- `packages/color/src/materials/materials.ts`
- `packages/types/src/models/conversion.model.ts`
- `packages/types/src/models/pattern.model.ts`

</details>

Resolution:

- PatternType / Prisma enum / PATTERN_TYPE_VALUES: + mosaic, pixel_quilt (after crochet). PatternMeta / ConversionParams / CreateConversionDto / service: + tile size, grout and quilt square next to everything else. web imageForm: #40's own copy of the beadCatalogueId fix dropped (one append stays).
- craft-profiles.ts: sizing + 'tile-size'/'quilt-square'; CellNoun + 'Squares'; CraftView + 'tile'; ChartPage + DMC_AS_REFERENCE; boardGuides false|'pegboard'|'tile-sheet' and chartPages from #40; converter.defaultColorCount REQUIRED (#40) - every profile now sets it (24, latch hook 10, mosaics/quilts 12); shopping group + 'tiles'/'fabric', unit + 'sheet', MaterialColumnLabel + 'Tile sheets'/'Yards'. mosaic/pixel_quilt get every field the others have (family, verb, gauge/instructions/colourwork nulls, allowsCustomColors, mirrorView false, focusFacesByDefault true, twoLevel null, countLabel). paletteNote stays string|null (#33).
- materials.ts: imports both pixel-quilt/tile-mosaic helpers and canvas mesh; estimateMaterial handles canvas yarn, rug yarn, grams, sheets and quilt yards; MaterialEstimate unit union.
- build-chart-pdf.ts: #40's bold lines every tile sheet (chartBoldEvery) in #27's tile loop; drawCraftPages after the legend/instructions. build-craft-pages.ts takes the paper (width, margin, addPage) so its pages follow #27's A4/Letter choice instead of hard-coded LETTER.
- build-chart-pdf.spec.ts: #40's mosaic/pixel-quilt tests appended; its own pdfText helper dropped (#37's ToUnicode-aware one decodes the embedded font) and pageCount kept.
- web pattern-rules: imports unioned; RenderMode + 'tile'; physicalUnit/sizingMeta handle tile-size and quilt-square; BeadSizing renamed CraftSizing (#40) with mesh/stitch fields (BeadSizing kept as an alias); one paletteNote(). printsBoardPages = boardGuides === 'pegboard' (it was boolean).
- size-math: computeFinishedSize(..., rowsPer10cm?, lattice?, groutMm = 0) - gauge, per-inch (fabric/canvas), quilt inches, else mm pitch (tile + grout) over the lattice extent; #40's spec call adapted. size-readout: rowGauge, lattice and groutMm inputs.
- converter: tile/quilt pickers after the gauge and colour-set fields (one paletteNote); #40's colour count reset kept via defaultColorCount(type).
- editor/pattern-view/grid-canvas/rendering: mirror + lattice + cellAspect + tileStyle; boardPegs via #40's boardSideFor; grout toggle next to the mirror toggle; sheet map / cutting list after the instructions section; one paletteNote.
- projects-list: mosaic/quilt fields next to gauge, mesh and stitch; createPattern passes ...craft (beadCatalogueId, boardPegs, beadStitch, tile/quilt) plus meshCount and the knit settings.
- shopping-list: tiles + fabric groups next to yarns, canvas yarn, rug yarn, seed beads; #40's neededFor/detailFor switch extended with seed-bead/canvas-yarn/rug-yarn; keys get #40's size prefix on top of #34's colour-set keys; amountsText (#38) and colourCode (#40) both.
- export.service.ts (auto-merged #21 code): board pages only for boardGuides === 'pegboard', not mosaics.
- Specs: both sides kept (projects-list spec: the knitting test's closing lines restored after splicing in #40's mosaic test).

Follow-up fix needed in this PR (integration commit `6204d5e`, "fix(integration): mosaics and quilts next to the other new crafts"):

> Belongs to #40 (mosaics, pixel quilts) when merged after #27, #33, #34, #36-#38:
>
> - build-materials-list.ts: #40 added a quilt cutting column whenever the
>   unit is 'yard', which needlepoint yarn (#36) also is; it now keys on
>   sizing === 'quilt-square'.
> - build-materials-list.spec.ts: mosaics/quilts have a paletteNote, so #33's
>   header rule makes their code column 'DMC colour reference'.
> - build-chart-pdf.spec.ts: the ToUnicode decoder now reads ligature entries
>   (<0066 0069> for 'fi'), which the cutting list's text contains.
> - craft-profiles.spec.ts: #40's tests assumed four existing crafts with an
>   undefined paletteNote and the 24-colour default everywhere else; lists and
>   expectations updated for knitting, crochet, needlepoint, latch hook and bead
>   weaving (paletteNote is string | null; mosaics/quilts start at 12 colours;
>   shopping has countLabel).
> - converter.component.spec.ts: the colour-set picker (#34) is the first
>   select now; the mosaic test finds the tile-size select by its label.
> - projects-list.component.spec.ts: the type list includes the crafts added
>   by #33/#36/#37/#38.

Migration: rename `20261208120000_add_mosaic_and_pixel_quilt_pattern_types` to `20261208120100_add_mosaic_and_pixel_quilt_pattern_types`.

Integration merge commit `M` = `cc4b7872f621e1fbce333603a8df239b1890d649`. Resolved tree commit: `6204d5e86060d7e0ce91c0f28d10c8e6dbf43be4` (the merge plus this PR's fix commit).

### #41 - feat: share patterns by link and a public gallery

Conflicted files (4):

<details><summary>file list</summary>

- `apps/api/prisma/schema.prisma`
- `apps/web/src/app/features/pattern-view/pattern-view.component.html`
- `apps/web/src/app/features/pattern-view/pattern-view.component.ts`
- `packages/types/src/models/pattern.model.ts`

</details>

Resolution:

- schema.prisma User relations: colorSets (#34) and patternReports (#41) both.
- PatternMeta: all craft fields kept; createdFrom gains 'copy' and copiedFrom (#41).
- pattern-view: 'Save colours as a set' (#34) and 'Share' (#41) buttons both; WordChart and ShareDialogComponent imports; sharing signal next to the mirror/knit/grout/colour-set signals.

Follow-up fix needed in this PR (integration commit `cab6418`, "fix(integration): gallery craft chips list every craft"):

> Belongs to #41 (sharing and gallery): its test listed the four crafts that
> existed when it was written; the gallery builds its chips from the craft
> profiles, so knitting, needlepoint, latch hook, bead weaving, the three
> crochet styles, mosaics and pixel quilts (#33, #36-#38, #40) are listed too.

Migration: rename `20261208120000_add_sharing_and_gallery` to `20261208120200_add_sharing_and_gallery`. Also needed: `git cherry-pick 955c6f6` (e2e crop-drag check, see Integration fixes). It was found after the resolved tree commit was cut.

Integration merge commit `M` = `85ee99797833a712e52857290dfbd4ceaeda525a`. Resolved tree commit: `cab641876d043c3891ec4c1e68b90b3c7734112e` (the merge plus this PR's fix commit).

### #42 - feat(beads): hexagon and round pegboards

Conflicted files (30):

<details><summary>file list</summary>

- `apps/api/src/modules/conversion/conversion.service.ts`
- `apps/api/src/modules/conversion/dto/analyze-image.dto.ts`
- `apps/api/src/modules/conversion/dto/create-conversion.dto.ts`
- `apps/api/src/modules/export/build-chart-pdf.spec.ts`
- `apps/api/src/modules/export/build-chart-pdf.ts`
- `apps/api/src/modules/imaging/analyze-image.ts`
- `apps/api/src/modules/imaging/build-grid-from-pixels.spec.ts`
- `apps/api/src/modules/imaging/build-grid-from-pixels.ts`
- `apps/api/src/modules/imaging/imaging.service.ts`
- `apps/api/src/modules/imaging/stitch-pixels.ts`
- `apps/web/src/app/data-access/conversions-api.service.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.spec.ts`
- `apps/web/src/app/domain/pattern/pattern-rules.ts`
- `apps/web/src/app/features/converter/converter.component.html`
- `apps/web/src/app/features/converter/converter.component.spec.ts`
- `apps/web/src/app/features/converter/converter.component.ts`
- `apps/web/src/app/features/editor/editor.store.spec.ts`
- `apps/web/src/app/features/editor/editor.store.ts`
- `apps/web/src/app/features/projects/projects-list.component.html`
- `apps/web/src/app/features/projects/projects-list.component.ts`
- `apps/web/src/app/shared/canvas/grid-rendering.service.spec.ts`
- `apps/web/src/app/shared/canvas/grid-rendering.service.ts`
- `apps/web/src/app/shared/ui/size-readout/size-readout.html`
- `apps/web/src/app/shared/ui/size-readout/size-readout.ts`
- `packages/color/src/crafts/craft-profiles.spec.ts`
- `packages/color/src/crafts/craft-profiles.ts`
- `packages/color/src/dither/error-diffusion.ts`
- `packages/types/src/dto/image-analysis.dto.ts`
- `packages/types/src/models/conversion.model.ts`
- `packages/types/src/models/pattern.model.ts`

</details>

Resolution:

- #42 was written against the pre-#32 imaging code and the pre-#27 PDF.
- craft-profiles.ts: CraftBoard/boards (#42) next to #40's boardGuides; fuse_bead keeps boardGuides 'pegboard' and gains boards {square, hexagon, round}; craftLattice(type, BeadStitch | {beadStitch, boardShape}) keeps #33's width/height cellAspect convention and returns pegboardLattice(outline) for shaped boards.
- PatternMeta / ConversionParams / AnalyzeImageParams / both DTOs / service / web conversions-api: boardShape added next to every craft field.
- error-diffusion.ts: ditherToPalette(pixels, w, h, labs, strength, toLab, transparent?, lattice?) - #22's transparent mask stays the 7th argument, #42's lattice is 8th; ditherOnLattice also skips transparent cells. #42's dither spec calls updated (null for transparent).
- build-grid-from-pixels.ts/spec (modify/delete, moved to packages/color by #32): #42's lattice option ported into packages/color/src/convert/build-grid.ts - off-board cells are excluded together with transparent ones from the palette choice, become EMPTY_CELL, lattice passed to ditherToPalette and removeStrayStitches, rare-colour threshold counts on-board opaque pixels; #42's two hexagon tests moved into build-grid.spec.ts. The old api files stay deleted.
- stitch-pixels.ts: latticePixels(buffer, w, h, lattice, options) returning {pixels, transparent} (#22/#24) + #42's cropToAspect for outlined boards. #42's spec block moved inside the '#37 lattice pixels' describe (it uses its helpers) and destructures { pixels }.
- imaging.service / analyze-image: craftLattice(type, opts) with boardShape; lattice passed to buildGridFromPixels next to conversionOptions/transparent/subjects; the advisor counts real pegs (latticeCellCount) and keeps #38's previewPalette.
- build-chart-pdf.ts: #42's separate LETTER buildPegboardPdf ported into #27's PaperSpec flow as drawPegboardPages (whole board, then actual-size page when the bead pitch fits the paper, then the legend), using the embedded font and the legend's symbols; spec: both sides.
- web pattern-rules: boardShapeOptions/patternBoardShape/isShapedBoard/shapedBoardSize + CraftSizing.boardShape; sizingMeta picks keep every craft field.
- converter: pegboard toggle and pegs-across field next to the gauge/colour-set/tile/quilt fields; gauge size readout kept after the W x H block; params send boardShape only for shaped boards.
- projects-list: board shape + pegs across next to gauge/mesh/tile/quilt; createPattern passes ...craft and replaces boardPegs with the board's width for shaped boards.
- editor.store: knitSettingsOf (#33) and offBoardCleared (#42) both; spec: #42's hexagon block appended to HEAD's spec.
- size-readout: canvas (#36) and shaped-board (#42) lines both; grid-rendering: comments merged.

Follow-up fix needed in this PR (integration commit `eb686eb`, "fix(export): no square board pages for a single hexagon or round pegboard (#42)"):

> #42 lets fuse-bead patterns be one hexagon or round pegboard. Board pages (#21, gated on boardGuides === 'pegboard' since #40) would tile such a pattern into square boards. printsBoardPages(type, meta) and ExportService.boardPages now leave shaped boards out; their chart PDF already has an actual-size page.
>
> Belongs to: #42 (interaction with #21/#40).

Also needed: `git cherry-pick f64ee75` (e2e: the pegboard size select next to 'Pegboard shape'). Stacked on #37: after #37 is merged, change this PR's base to `develop`. It carries #37's migration folder; merging `develop` into it picks up #37's rename.

Integration merge commit `M` = `2b4cab1f771c2d3b114d7b09742fbc54ae3da836`. Resolved tree commit: `eb686eb32bdd06966137defc933d121978360656` (the merge plus this PR's fix commit).

### #43 - feat(web): install Hobbygrid as an app and keep charts offline

Conflicted files (5):

<details><summary>file list</summary>

- `apps/web/angular.json`
- `apps/web/src/app/features/editor/editor.component.html`
- `apps/web/src/app/features/editor/editor.store.ts`
- `apps/web/src/app/features/pattern-view/pattern-view.component.spec.ts`
- `apps/web/src/app/features/pattern-view/pattern-view.component.ts`

</details>

Resolution:

- angular.json: #34's webWorkerTsConfig kept; assets gain #43's public/ folder (manifest, icons).
- editor.store save(): goes through #43's PatternSyncService (offline queue) with HEAD's full meta (beadCatalogueId for bead crafts #16, knitSettingsOf #33).
- editor.component.html: #43's offline status line after Save, then #27's paper toggle.
- pattern-view: ColorSetsApiService (#34) and PatternSyncService (#43) both; load() uses #43's 'loaded' variable plus pending offline changes, and still sets knitMethod (#33) and grout colour (#40).
- pattern-view spec: #43's offline-progress test appended after the mosaic/pixel-quilt blocks.

Also needed: `git cherry-pick b0deb39` (the installable-app e2e suite no longer hangs when it skips itself).

Integration merge commit `M` = `2d3d8fe59b521e497f415cca4beb6c059a4544fd`. Resolved tree commit: `2d3d8fe59b521e497f415cca4beb6c059a4544fd` (the merge itself).

## Final checklist

- [ ] Merge in the order above. Merge each PR only after its CI is green.
- [ ] Retarget #38 and #39 to `develop` after #33, and #42 after #37.
- [ ] For each conflicting PR: `git merge origin/develop`, then
      `git read-tree -u --reset <resolved tree commit>` (or resolve by hand
      with the notes), then the migration rename snippet (from #34 on), then
      commit and push.
- [ ] Include each PR's integration fix (#33, #34, #37, #38, #40, #41, #42).
      The read-tree flow does this.
- [ ] Rename the migration folders (#34, #36, #37, #40, #41) before any of
      them reaches a shared database, or leave them as they are on purpose.
- [ ] Cherry-pick the e2e fixes into #41 (`955c6f6`), #42 (`f64ee75`) and
      #43 (`b0deb39`).
- [ ] Consider building the web app before the Playwright job in CI. Without
      `dist/apps/web/browser/sw.js`, #43's installable-app suite skips itself.
- [ ] Close #35 as a duplicate of #24 (optionally carry over its two extra
      assertions).
- [ ] After the last merge: `pnpm install --frozen-lockfile`, `prisma generate`,
      `pnpm nx run-many -t lint test build`, `pnpm nx run api:bench`,
      `prisma migrate reset` on a scratch database, Playwright e2e.
- [ ] Optionally raise the `anyComponentStyle` warning budget or trim
      `editor.component.scss` (4.51 kB against a 4.10 kB warning).
- [ ] Second round (#52 to #58): follow [its own checklist](#second-round-checklist).
- [ ] Close the integration PR without merging and delete
      `integration/all-open-prs`.

## Second round: #45 to #58

These PRs were opened after the first round of this guide. They were merged
onto the integration branch after #43, in this order:

**#52 → #45 → #46 → #47 → #48 → #49 → #50 → #53 → #54 → #55 → #56 → #57 →
#58**; close #51 (replaced by #53).

Stacked PRs and what to retarget to `develop` once their base is merged:

| PR  | Base branch                      | Base PR |
| --- | -------------------------------- | ------- |
| #52 | `feature/offset-grids`           | #37     |
| #53 | `fix/even-count-peyote-start`    | #52     |
| #45 | `feature/installable-app`        | #43     |
| #46 | `feature/sharing-gallery`        | #41     |
| #49 | `feature/mosaics-quilts`         | #40     |
| #50 | `feature/crochet`                | #38     |
| #55 | `feature/gallery-moderation`     | #46     |
| #56 | `feature/gallery-comments-likes` | #55     |

#47, #48, #54, #57 and #58 target `develop` directly.

The read-tree flow from [How to resolve a PR quickly](#how-to-resolve-a-pr-quickly)
works the same way: for each PR, check that
`git diff M^1 origin/develop -- . ':!apps/api/prisma/migrations'` prints
nothing, then `git read-tree -u --reset <resolved tree>`. The new migrations
(#46 `20261209120000`, #55 `20261210120000`, #56 `20261211120000`) have
unique timestamps, so the rename snippet is unchanged.

### Second-round integration fix

Commit `42542d46fe6e3a1c5e7bcfe62a6e133675f40e45` has three test fixes that
belong to two PRs. Take the files, not the commit:

- **In #47** (after its resolved tree):
  `git checkout 42542d4 -- apps/web/src/app/app.spec.ts apps/web/src/app/features/converter/converter-page.spec.ts`.
  #47's header test used a `fixture` from an `App` suite that #46 had
  restructured, so it moves into the suite that has one. The converter-page
  test needs #32's worker mocked (`import.meta`) and #34's colour sets
  service provided; it also stubs #58's design status, which is harmless
  before #58.
- **In #58** (after its resolved tree):
  `git checkout 42542d4 -- apps/api/src/modules/color-sets/color-sets.http.spec.ts`.
  #34's HTTP test builds the converter's controller, which needs #58's
  `TextDesignLimiter`.

### #52 - fix(beads): even-count peyote starts on the correct side

No conflicts. `M` = `89746b864e1fdc0b5740d298995c52d990d45bc3` (resolved tree: `M`).

### #45 - ci: run the offline-app browser tests on every pull request

Conflict: `.github/workflows/ci.yml` (#24's `e2e` job against #45's
`offline-app` job). Resolution: one job, as #45's description proposes.
#24's job keeps its browser cache and report upload and gains #45's steps:
print the Chrome version, build the web app for production (writes
`sw.js`), and run all browser tests with `E2E_REQUIRE_PWA_BUILD=1` and
`E2E_BROWSER_CHANNEL=chrome`. Only the installable-app suite reads the
channel, so the other suites stay on bundled Chromium. Squash-merge #45 (its
history has a debugging commit).

`M` = `42e9eddebe68428aa2d2f0a6f48780ea2038923b` (resolved tree: `M`).

### #46 - feat: moderator role and a report review queue

Conflicts: `README.md` (both sections kept: signed links and file cleanup,
then "Moderators and admins"), `apps/api/prisma/schema.prisma` (`User` keeps
`colorSets` from #34 and gains #46's named report relations).

`M` = `02e16f92b7e5b5ffa934db7ddd72af52e0a25ea8` (resolved tree: `M`).

### #47 - feat(web): beginner mode for kids and first-timers

Conflicts (5): `app.html` and `app.ts` (#43's install button, offline
banner and update toast, plus #47's beginner toggle), `editor.component.ts`
(both imports; the keyboard-shortcut guard keeps #37's staggered-lattice
check and adds #47's beginner tool limit), `craft-profiles.ts` and its spec.
In the profiles, the `beginner` block goes after each craft's merged
`shopping` line (with `countLabel`), and `BEGINNER_CRAFTS` after
`CRAFT_PROFILES` and the craft-family helpers.

`M` = `bcb1e0844127706cb98440d726142e5fb974a8d7`. Then apply this PR's part
of the [second-round integration fix](#second-round-integration-fix).

### #48 - feat(beads): 3D projects from flat pieces with an assembly guide

Conflicts (3): `packages/color/src/index.ts` (both exports),
`projects.service.ts` (`BadRequestException` plus #30's `Prisma` type and
`StoredFilesService`, and #48's DTO import) and its spec (both test blocks;
#30's "remove (stored files)" block is closed before #48's `createBead3d`
block).

`M` = `ed20722abcc4feb6aafb50f98835183c9946c3ef` (resolved tree: `M`).

### #49 - fix: legend titles, yard fractions and the hours-left estimate

Conflicts (9). #49 only knew the four original crafts plus mosaics and
quilts:

- `craft-profiles.ts`: `legendTitle` and `paceEstimate` added to the merged
  interface; every craft gets them. The seven crafts from other PRs: knitting,
  crochet (3 styles), needlepoint and latch hook get `'Yarn legend'`, filet
  `'Thread legend'`, bead weaving `'Bead legend'`; all seven are worked cell
  by cell, so `paceEstimate: true`. The spec lists all 13.
- `build-materials-list.ts`: the readable "Fabric to buy" column keys on
  `quilt` (`sizing === 'quilt-square'`), not `unit === 'yard'`, because
  needlepoint yarn is also sold by the yard.
- `build-craft-pages.ts`: #27's paper-aware margins plus #49's `PDF_YARDS`.
- `editor.store.ts`: `fabricCount` and `meshCount` from the meta, plus
  #49's tile and quilt-square sizes.
- `materials.ts`: imports merged; `CraftProfile` is no longer used there.

`M` = `c8fbeaca1c87324688ac7ac6ad0a96b526eb50a7` (resolved tree: `M`).

### #50 - fix(export): C2C row numbers on the chart PDF

Conflicts (2), rebuilt rather than merged: #50 drew numbers on the old
Letter/Helvetica 14 pt chart, which #27 replaced. On the new chart
(`build-chart-pdf.ts`), `c2cRowStartsOnPage(pattern, page)` finds the row
starts on each page; a row-start cell draws its symbol in the upper part of
the cell and the row number on a white tab below
(`ROW_NUMBER_TAB_SHARE` = 0.36 of the cell). The spec keeps #27's
CMap-decoding `pdfText` and tests the row starts through
`c2cRowStartsOnPage`: the hand-worked 3 x 2 case, every diagonal exactly
once across several pages (counted on the page that owns the cell, not in
the grey overlap), and nothing for other crafts. Checked by eye on a
rendered page.

`M` = `ee4594bae71a1f3268b104fe2e847e205c1f332c` (resolved tree: `M`).

### #53 - feat(beads): odd-count flat peyote turns

Conflict: `build-chart-pdf.ts` imports (#42's lattice helpers and #53's
odd-count helpers, both kept).

`M` = `4594799496e324fc750e21b548b6023250534778` (resolved tree: `M`).

### #54 - feat(shopping): where-to-buy links and a copyable order list

Conflicts (8):

- `craft-profiles.ts`: `shopping.buyAs` added to the merged shopping type.
  Cross-stitch `'dmc-thread'`, diamond `'dmc-drill'`, fuse beads
  `'bead-line'`, every other craft `null` (their DMC colours are only a
  reference for yarn, wool, seed beads, tiles or fabric). Spec expectations
  gain `buyAs: null`.
- `shopping-list.ts`: `ShoppingLine` and the accumulator get both sides'
  fields (`beadCatalogueId` from #26; `unit`, `shopItem`, `brandLabel` from
  #54). Colours from a user's own set (#34) get no shop item. The unit names
  cover yards, grams and sheets too.
- `shopping.component.*`: imports, the substitutes column (#26) and the buy
  column (#54) both, both style blocks. The substitutes test expects the
  extra "Where to buy" header and reads the second-to-last cell.
- `settings.component.ts`: both imports.

`M` = `7aae3fdfdc2313e76f65a47db6cbea26760ccb1d` (resolved tree: `M`).

### #55 - feat(gallery): likes and comments

Conflict: `app.module.ts` imports (`ColorSetsModule` and `CommunityModule`).

`M` = `4024a17fe22ed1d88c71c7f3952c5169e97000de` (resolved tree: `M`).

### #56 - feat(community): challenges and stitch-alongs

Conflict: `app.module.ts` imports (`ChallengesModule` and `ColorSetsModule`).

`M` = `97cb35cbd91db8e708167bc74161bd4d9cf88b01` (resolved tree: `M`).

### #57 - feat(export): machine embroidery files (DST, EXP) for cross-stitch

Conflicts (6). #57 was written before #25 (signed links) and #30 (export
clean-up):

- `storage-keys.ts`: new `embroideryExportKeys(patternId)`.
- `export.service.ts`: the embroidery files are written after the chart
  files; the stale-file clean-up keeps them when they were written (and
  removes them when a pattern stops being cross-stitch); `signedLinks` signs
  them, and `links()` includes them when `embroidery.dst` exists.
- Spec: the five-file test uses a diamond pattern; the embroidery test checks
  signed links; a new test covers the clean-up; #30's regenerate test now
  expects the three embroidery files for its cross-stitch pattern.
- `craft-profiles.ts`: `machineEmbroidery` added next to `mirrorView` and
  `paceEstimate`; every craft except cross-stitch is `false`.
- `index.ts`, `export.dto.ts`, editor spec: both sides.

`M` = `ff0f192e1c17356b86dfaf7abaf9d4e8ae7cc30e` (resolved tree: `M`).

### #58 - feat(ai): describe a design and the AI draws it as a pattern

Conflicts (4): `conversion.controller.ts` (#34's `ColorSetsService` and
#58's `TextDesignLimiter`), `imaging.service.ts` (#32 moved the conversion
core to `@hobbygrid/color`, so of #58's imports only `renderTextDesign` is
added; #31's `findFaces` and #42's `latticePixels` stay),
`converter.component.ts` (live preview and colour sets, then #58's status
check), and its spec (both suites).

`M` = `220354f133e3defb9d51a618509c34a962168648`. Then apply this PR's part
of the [second-round integration fix](#second-round-integration-fix).

### Second-round checklist

- [ ] Close #51 (replaced by #53).
- [ ] Merge #52 → #45 → #46 → #47 → #48 → #49 → #50 → #53 → #54 → #55 →
      #56 → #57 → #58, retargeting stacked PRs (table above) to `develop`
      after their base is merged.
- [ ] Squash-merge #45.
- [ ] Apply the second-round integration fix in #47 and #58.
- [ ] After the last merge, run the same checks as above; the browser tests
      now include the offline-app suite (#45), which needs the production
      build first.
