# DMC color dataset

`dmc-colors.json` (454 entries: code, name, hex, rgb, precomputed Lab) is derived from:

- **Source**: Adrian Jongenelen, _CrossStitchCreator_,
  `CrossStitchCreator/Resources/DMC Cotton Floss converted to RGB Values.csv`
  https://github.com/adrianj/CrossStitchCreator
- This is the same underlying dataset used by the widely-cited
  [`sharlagelfand/dmc`](https://github.com/sharlagelfand/dmc) R package
  ("Convert Colour to DMC Embroidery Floss and Back").

## Regenerating

`source.csv` in this folder is the checked-in source data, unmodified except
for three names where an encoding error had turned a hyphen into `?` (606
Orange-Red Bright, 918 Red-Copper Dark, 919 Red-Copper). To
regenerate `dmc-colors.json` (e.g. after correcting an entry in the CSV),
run from the repo root:

```
node tools/generate-dmc-colors.js
```

This parses `source.csv` and computes CIELAB (D65, 2-degree observer) for
every entry from its RGB value, so `nearestDmc` never has to convert color
spaces at match time.

## Licence note

`adrianj/CrossStitchCreator` has no licence file. The MIT licence that covers
this data is that of `sharlagelfand/dmc` (Copyright (c) 2020 Sharla Gelfand),
which redistributes the same table as `data-raw/floss_adrianj.csv`.

## Known gaps

- The newer DMC shades 01–35 (added in 2017–2018) and the other shades past
  the 454 here are missing. As of December 2026 no openly licensed source with
  RGB values for them was found: every machine-readable list checked
  (`ksletmoe/dmc_floss_gimp_color_palette_generator`,
  `DavidPagels/dmc-floss-helper`, `makebead/craft-color-codes`,
  `chartastitch/dmc-ciede2000-reference`) carries the same values copied from
  colour-chart web pages (my.crazyartzone.com, floss.maxxmint.com) that state
  no licence, whatever licence the repository itself has. They are left out
  until such a source exists.
- Anchor thread codes are not included (DMC only, see `PLAN.md` assumptions).
  No openly licensed Anchor stranded cotton list was found either:
  `hypercompetent/xstitch` has no licence and Ink/Stitch's Anchor palette is
  GPL-3.0.
- Diamond-painting "drill" colors reuse this same DMC set rather than a
  separate manufacturer list, since real diamond painting kits are commonly
  DMC-numbered.
