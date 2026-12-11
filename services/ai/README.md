# Hobbygrid AI service

Optional FastAPI microservice for AI-assisted conversion steps. The main
app works fully without this running (see `AiProvider`/`NullAiProvider` in
`apps/api/src/modules/imaging`); this service is only consulted when
`AI_SERVICE_URL` is configured for `apps/api`.

## Endpoints

- `GET /health` → `{ "status": "ok" }`
- `POST /background-removal` (multipart `file`) → PNG with alpha
  transparency, via [rembg](https://github.com/danielgatis/rembg). Downloads
  its model (~176MB) from GitHub on first use if not already cached -
  requires network access the first time this endpoint is called.
- `POST /upscale` (multipart `file`, query `scale` 1-4, default 2) → PNG.
  **This is classical Lanczos resampling (Pillow), not a trained
  super-resolution model** - no pretrained weights are bundled or
  downloaded. Swapping in a real model (e.g. ESRGAN/EDSR via
  `cv2.dnn_superres`) only touches the `upscale` function in `app/main.py`;
  the route contract and the Nest-side `AiProvider` interface stay the same.

- `GET /vision-advice/status` → `{ "enabled": bool, "model": str }`
- `POST /vision-advice` (multipart `file`, `target_type`, `width`, `height`,
  `color_count`) → an AI second opinion on how well the photo will turn into
  a pattern: `{ subject, verdict, summary, keep[], lose[], tips[] }`.
  Uses Claude (`claude-opus-5-5` by default; override with
  `VISION_ADVISOR_MODEL`) through the official `anthropic` SDK, with
  structured JSON output and the API's safety fallback. **Off unless
  `VISION_ADVISOR_ENABLED=1`** - it sends the photo (shrunk to 1024 px) to
  Anthropic, so whoever runs the service has to opt in. Credentials come
  from `ANTHROPIC_API_KEY` (or an `ant auth login` profile). Errors come back
  as plain-language `detail` messages: 503 when not enabled or no
  credentials, 429 when rate limited, 422 when the model declined or gave no
  usable answer. The converter only shows its "Ask AI" button when the
  status endpoint says it's enabled, and only calls it when the user clicks.

- `GET /text-design/status` → `{ "enabled": bool, "model": str }`
- `POST /text-design` (JSON `description`, `target_type` one of `cross_stitch`,
  `diamond`, `fuse_bead`, `color_by_number`, `width` and `height` 8-64,
  `color_count` 2-16) → a pixel-art design drawn cell by cell from the
  description: `{ title, palette: [{ key, hex, name }], rows: [str], width,
height, repaired_cells }`. Claude answers with the grid itself (structured
  JSON output), not an image to convert, so every cell is a choice at the
  final size. The answer is checked and made exactly width x height: unknown
  letters are filled with the main colour, and an answer that needs more
  than 15% of its cells fixed is refused as "did not fit the grid". The API
  renders the grid as a PNG and the converter treats it like a photo at
  exactly that size, so colours are matched to real threads or beads the
  usual way. **Off unless `TEXT_DESIGNER_ENABLED=1`** - it sends the
  description to Anthropic. Model: `claude-opus-5-5` unless
  `TEXT_DESIGNER_MODEL` is set. Errors follow the vision advice rules (503,
  429, 422). The API also caps designs per person per hour
  (`TEXT_DESIGNS_PER_HOUR`, default 20), since each is a paid call.

## Running locally

```sh
python -m venv .venv
source .venv/bin/activate   # or .venv\Scripts\activate on Windows
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

## Testing

```sh
pip install -r requirements-dev.txt
pytest
```

The vision advice tests use a fake Anthropic client (no network, no key);
they check the exact request sent and every failure path, including what
happens with the feature on but no credentials.

The background-removal success path (an actual `rembg.remove()` call) is
deliberately not exercised by the test suite - it would trigger that
~176MB model download on first run. The test suite does verify the route
degrades correctly (400 or 503, never a crash) without needing the model.

## Docker

```sh
docker build -t hobbygrid-ai .
docker run -p 8000:8000 hobbygrid-ai
```

See the root `docker-compose.yml` for wiring this in alongside the rest of
the stack (M6 adds an `ai` service there, disabled by default since it's
optional and has a large image due to `onnxruntime`).
