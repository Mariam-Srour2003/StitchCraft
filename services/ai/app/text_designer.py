"""Pattern from a description: Claude draws a small pixel-art design.

The person types what they want ("a fox curled up in autumn leaves") and
the pattern size; Claude answers with the design itself as a grid of
palette keys - not an image to convert - so every cell is a deliberate
choice at the size it will be stitched or beaded. The API turns the grid
into a picture the normal converter then maps to real threads or beads.

Off unless TEXT_DESIGNER_ENABLED=1 - turning it on sends descriptions to
Anthropic's API. Credentials come from the environment the usual way
(ANTHROPIC_API_KEY, or an `ant auth login` profile).
"""

from __future__ import annotations

import json
import os
import re
from typing import Literal

import anthropic
from pydantic import BaseModel, Field, ValidationError

DEFAULT_MODEL = "claude-opus-5-5"
MIN_SIDE = 8
MAX_SIDE = 64
MIN_COLORS = 2
MAX_COLORS = 16
MAX_DESCRIPTION = 300
# Keys the model may use, in order: easy to tell apart in a grid of text.
KEYS = "ABCDEFGHJKLMNPQRSTUVWXYZ"

TargetType = Literal["cross_stitch", "diamond", "fuse_bead", "color_by_number"]

CRAFT_NAMES: dict[str, str] = {
    "cross_stitch": "a cross-stitch pattern (one cross per cell)",
    "diamond": "a diamond painting (one drill per cell)",
    "fuse_bead": "a fuse-bead design on a pegboard (one bead per cell)",
    "color_by_number": "a paint-by-number canvas (each cell painted one colour)",
}


class DesignColor(BaseModel):
    key: str = Field(description="One capital letter used in the rows for this colour.")
    hex: str = Field(description="The colour as #RRGGBB.")
    name: str = Field(description="A plain colour name, e.g. 'warm orange'.")


class TextDesign(BaseModel):
    title: str
    palette: list[DesignColor]
    rows: list[str]
    # Filled in after checking the model's answer; not part of the schema.
    width: int = 0
    height: int = 0
    repaired_cells: int = 0


class TextDesignUnavailable(Exception):
    """The model declined or returned nothing usable; the caller shows a polite message."""


OUTPUT_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "palette": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "key": {"type": "string"},
                    "hex": {"type": "string"},
                    "name": {"type": "string"},
                },
                "required": ["key", "hex", "name"],
                "additionalProperties": False,
            },
        },
        "rows": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["title", "palette", "rows"],
    "additionalProperties": False,
}

SYSTEM_PROMPT = """You design pixel art that people make by hand as needlework or craft: cross-stitch, diamond painting, fuse beads, paint by number.

You will get a description and an exact grid size and colour limit. Draw the design yourself, cell by cell, as a grid of letters: every cell is one stitch, drill or bead, so the design must read clearly at exactly that size. Rules:

- Exactly the given number of rows, each exactly the given number of characters wide.
- Use only the letters you list in the palette, one letter per colour, at most the given number of colours. Fill every cell: the background is a colour too (keep it plain unless the description asks for a scene).
- Make the subject large and centred, with a clear silhouette and outline where it helps. Prefer flat areas of colour to noise; avoid single isolated cells of a colour, which are tedious to make.
- Pick colours that look good together and that real threads or beads can match (no near-duplicates).
- The title is a short name for the design.

If the description asks for a real person, a trademarked character or logo, or anything unsuitable for a family craft site, draw a respectful generic alternative instead (e.g. "a friendly cartoon mouse" rather than a famous one) and say so in the title."""


def enabled() -> bool:
    return os.environ.get("TEXT_DESIGNER_ENABLED", "").lower() in {"1", "true", "yes", "on"}


def model_name() -> str:
    return os.environ.get("TEXT_DESIGNER_MODEL") or DEFAULT_MODEL


def request_text(description: str, target_type: str, width: int, height: int, color_count: int) -> str:
    craft = CRAFT_NAMES.get(target_type, "a craft pattern")
    return (
        f"Design {craft}: {width} cells wide by {height} cells tall, at most {color_count} colours "
        f"(palette letters from {KEYS[:color_count]}).\n\nDescription: {description}"
    )


HEX = re.compile(r"^#?([0-9a-fA-F]{6})$")


def tidy(raw: TextDesign, width: int, height: int, color_count: int) -> TextDesign:
    """Checks the model's grid and makes it exactly what was asked for.

    Colours: valid hex only, unique single-letter keys, at most color_count.
    Rows: trimmed or padded to width, cut or extended to height; any cell
    with an unknown letter takes the most common colour. Too many repairs
    means the answer is not a real drawing at this size.
    """
    palette: list[DesignColor] = []
    seen: set[str] = set()
    for color in raw.palette:
        key = color.key.strip()[:1].upper()
        match = HEX.match(color.hex.strip())
        if not key or key in seen or not match:
            continue
        seen.add(key)
        palette.append(DesignColor(key=key, hex="#" + match.group(1).upper(), name=color.name.strip()[:40]))
        if len(palette) == color_count:
            break
    if len(palette) < 1:
        raise TextDesignUnavailable("The AI's design had no usable colours.")

    keys = {c.key for c in palette}
    counts: dict[str, int] = {}
    for row in raw.rows:
        for ch in row:
            if ch in keys:
                counts[ch] = counts.get(ch, 0) + 1
    filler = max(counts, key=counts.get) if counts else palette[0].key

    repaired = 0
    rows: list[str] = []
    for r in range(height):
        source = raw.rows[r] if r < len(raw.rows) else ""
        cells = []
        for c in range(width):
            ch = source[c] if c < len(source) else None
            if ch in keys:
                cells.append(ch)
            else:
                cells.append(filler)
                repaired += 1
        rows.append("".join(cells))
    if repaired > width * height * 0.15:
        raise TextDesignUnavailable("The AI's design did not fit the grid size. Try again or pick another size.")

    used = {ch for row in rows for ch in row}
    palette = [c for c in palette if c.key in used]
    return TextDesign(
        title=raw.title.strip()[:80] or "AI design",
        palette=palette,
        rows=rows,
        width=width,
        height=height,
        repaired_cells=repaired,
    )


def design(
    client: anthropic.Anthropic,
    description: str,
    target_type: str,
    width: int,
    height: int,
    color_count: int,
) -> TextDesign:
    response = client.beta.messages.create(
        model=model_name(),
        max_tokens=32000,
        system=SYSTEM_PROMPT,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        output_config={
            "effort": "high",
            "format": {"type": "json_schema", "schema": OUTPUT_SCHEMA},
        },
        messages=[
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": request_text(description, target_type, width, height, color_count),
                    }
                ],
            }
        ],
    )

    if response.stop_reason == "refusal":
        raise TextDesignUnavailable("The AI declined to draw that. Try describing something else.")
    if response.stop_reason == "max_tokens":
        raise TextDesignUnavailable("The AI's design was cut off. Try a smaller size.")

    text = next((block.text for block in response.content if block.type == "text"), None)
    if not text:
        raise TextDesignUnavailable("The AI returned no design.")
    try:
        raw = TextDesign.model_validate(json.loads(text))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise TextDesignUnavailable("The AI's design could not be read.") from exc
    return tidy(raw, width, height, color_count)
