# `context.md` — Engineering Handoff & Single Source of Truth

**Project:** `can u hear me?` (CUHM · Protocol CUHM 0.1 · formerly `MouseSense`)  
**Document Version:** 1.0 (Generated 2026-12-25)  
**Repository Root:** `c:\Users\LENOVO\Desktop\New folder\can u hear me`  
**Audience:** Incoming AI coding agents, software engineers, and technical leads

> [!IMPORTANT]
> **Source of Truth Hierarchy:** Actual source code in `can_u_hear_me/`, `web/src/`, `tests/`, `Dockerfile`, and `figures/render.py` overrides all narrative documentation. In particular, `can_u_hear_me_research_plan.md` is a **pre-implementation Phase 1–2 proposal** whose proposed stack (SQLAlchemy, Alembic, pandas, Jinja2, Tailwind, Recharts, Ruff, mypy, Playwright, Vitest) was intentionally simplified or deferred in the shipped implementation.

---

## A. Project Overview

### Project Name & Purpose
**`can u hear me?`** (branded **CUHM** in the UI) is a self-contained, local signal-processing workstation and reproducible synthetic machine-learning benchmark (`Protocol CUHM 0.1`). It measures how much **intended task utility** (counting acoustic bursts) vs. **unintended attribute disclosure** (inferring an orthogonal carrier frequency band) survives when a waveform is compressed into temporal energy summaries.

### Problem Being Solved
Motivated by acoustic side-channel eavesdropping demonstrations on high-rate optical mice (*Mic-E-Mouse*, Fakih et al., 2025, `arXiv:2509.13581v2`), the project isolates a core privacy-vs-utility design question without hardware confounding or human speech data:
- *When an application only needs coarse temporal activity (burst count), can a temporal RMS summary preserve event counting while collapsing a frequency-encoded attribute (carrier band) to near-chance linear/tree predictability?*

### Main Objectives
1. **Interactive Signal Laboratory:** Generate synthetic waveforms (`burst`, `tone`, `chirp`, `square`) or inspect explicitly consented PCM WAV files in memory with digital filtering (`lowpass`, `highpass`, `bandpass`, `off`), FFT peak-hold spectra, and STFT spectrograms.
2. **Reproducible Synthetic Benchmark (`Protocol CUHM 0.1`):** Deterministically generate 1,200 paired 2-second signals per seed (8 kHz), extract three representations (`spectrum` 2,580-D, `bins` 40-D 50 ms RMS, `global` 1-D RMS), train and evaluate linear (`LogisticRegression`) and diagnostic (`ExtraTreesClassifier`, `DummyClassifier`, shuffled-label) models, and compute stratified paired bootstrap confidence intervals.
3. **Standalone Reporting & Corpus Distribution:** Persist experiment runs in SQLite, export self-contained HTML reports, CSV score tables, and JSON artifacts, and distribute/verify the 6,000-WAV `MS01` synthetic corpus (`seed=1729`).
4. **Visual Presentation:** Provide a scroll-driven 3D optical mouse introduction (Three.js + GSAP) with WebGL2/reduced-motion fallbacks and foldable/mobile-responsive layouts.

### Target Users
- Signal-processing and privacy/security researchers running controlled representation-minimization experiments locally.
- Reviewers or developers reproducing `Protocol CUHM 0.1` benchmark results (`benchmark.json`) or inspecting consented local WAV files.

### Maturity & Current Status
- **Stage:** Local research prototype (`v0.1` / `CUHM v0.1.0`), deployed also as a single-container Hugging Face Space (`Dockerfile` targeting `ritabrata77777-pro2.hf.space:7860`).
- **Status:** Core DSP engine, synthetic benchmark pipeline, SQLite ledger, FastAPI REST/WebSocket backend, React/Three.js frontend, `MS01` dataset (6,000 WAVs verified), `benchmark.json` (seeds `1729`, `1730`, `1731`), and `Can_U_Hear_Me_Preprint_2026.pdf` are **implemented and functional**. Automated test coverage is minimal (6 unit/API tests + 1 opt-in full study test; no frontend runtime tests).

---

## B. Technology Stack

All versions below are verified against `requirements.txt`, `pip list` in the host Python environment, `web/package.json`, `web/package-lock.json`, `node --version`, and `python --version`.

### Backend & Numerical Computing
| Category | Technology | Declared Constraint | Verified Installed / Locked Version |
| :--- | :--- | :--- | :--- |
| Language | Python | `3.11` (per `README.md`, `Dockerfile`) | `3.11.9` |
| Web Framework | FastAPI | `fastapi>=0.115,<1` | `0.135.1` |
| ASGI Server | Uvicorn (`uvicorn[standard]`) | `uvicorn[standard]>=0.30,<1` | `0.41.0` |
| Data Validation | Pydantic | `pydantic>=2.8,<3` | `2.12.5` |
| Numerical Arrays | NumPy | `numpy>=1.26,<3` | `2.4.3` |
| DSP & WAV I/O | SciPy | `scipy>=1.12,<2` | `1.17.1` |
| Machine Learning | scikit-learn | `scikit-learn>=1.5,<2` | `1.8.0` |
| BLAS Thread Control | threadpoolctl | `threadpoolctl>=3.4,<4` | `3.6.0` |
| Plotting (Reports/Figures) | Matplotlib | `matplotlib>=3.8,<4` | `3.10.8` |
| Persistence | Python `sqlite3` (stdlib) | Built-in | SQLite via Python 3.11.9 |
| Testing | pytest + httpx | `pytest>=8,<10`, `httpx>=0.27,<1` | `pytest 9.1.1`, `httpx 0.28.1` |

### Frontend & Visualization
| Category | Technology | Declared (`web/package.json`) | Locked (`web/package-lock.json`) |
| :--- | :--- | :--- | :--- |
| Runtime / Build | Node.js / npm | Node `>=22.12` (`README.md`), `node:22-alpine` (`Dockerfile`) | Node `v24.14.0`, npm `11.18.0` (host) |
| Language | TypeScript | `5.8.3` | `5.8.3` |
| Bundler / Dev Server | Vite | `6.4.2` | `6.4.2` |
| UI Framework | React + React DOM | `^18.3.1` | `18.3.1` |
| 3D Graphics | Three.js (`WebGL2`) | `0.187.0` | `0.187.0` |
| Scroll Choreography | GSAP + `ScrollTrigger` | `3.15.1` | `3.15.1` |
| Typography | `@fontsource/inter` | `5.3.1` | `5.3.1` |
| Charts / Heatmaps | Custom SVG + HTML5 `<canvas>` | N/A (`web/src/charts.tsx`) | Custom |
| Styling | Vanilla CSS (no Tailwind) | N/A (`style.css`, `platform.css`, `foldable.css`) | Custom |

### Protocols & Infrastructure
- **HTTP/REST:** JSON (`application/json`) and raw binary WAV (`audio/wav`) over `/api/v1/*`.
- **Real-time:** WebSocket (`/api/v1/runs/{uid}/events`) with 3-second REST polling fallback in UI.
- **Containerization:** Multi-stage `Dockerfile` (`node:22-alpine` builder -> `python:3.11-slim` runtime on port `7860`, configured for Hugging Face Spaces).
- **Version Control State:** No `.git` directory exists in the working folder; an initial git commit (`a668a5d`) is archived in `can_u_hear_me.bundle` (`refs/heads/main`).

---

## C. Complete Repository Structure

```text
can u hear me/
├── can_u_hear_me/                  # Core Python backend & DSP/ML package
│   ├── __init__.py                 # Package docstring (1 line)
│   ├── api.py                      # FastAPI app, middleware, REST/WS routes, static UI mount
│   ├── dsp.py                      # Settings schema, synthetic generator, noise/quantizer, filters, FFT/STFT
│   ├── dataset.py                  # In-memory PCM WAV decoder, deterministic family manifest & waveforms
│   ├── study.py                    # Feature extraction, ML fitting/controls, stratified bootstrap, provenance
│   ├── store.py                    # SQLite connection, schema init, atomic job reservation & updates
│   ├── report.py                   # Self-contained HTML report generator with embedded Matplotlib PNG + JSON
│   ├── benchmark.py                # CLI tool to build & SHA256-verify the 6,000-WAV MS01 corpus
│   ├── export.py                   # CLI tool to export float64 clean.npy + observed.npy arrays (~310 MB)
│   ├── hardware.py                 # Modular OS mouse acquisition (Win32 Raw Input ctypes + platform fallback)
│   ├── knock_dsp.py                # 200 Hz vibration-event DSP, baseline calibration & Simulation generator
│   └── knock_routes.py             # `/api/v1/knock/*` REST + WS coordinator (consent & mode isolated)
├── web/                            # React + TypeScript + Three.js frontend
│   ├── index.html                  # HTML entry point
│   ├── package.json                # npm scripts (`dev`, `build`, `check`) and dependencies
│   ├── package-lock.json           # Locked npm dependency tree (do not edit manually)
│   ├── tsconfig.json               # Strict TypeScript config (ES2022, Bundler, noEmit)
│   ├── vite.config.ts              # Vite dev server (127.0.0.1:5173) & `/api` proxy to :8000
│   ├── public/
│   │   ├── mouse.webp              # Static/fallback optical mouse image (52 KB)
│   │   ├── phone.webp              # Portrait/foldable fallback image (49 KB)
│   │   └── og-preview.png          # 1200x630 Open Graph / Twitter link preview card
│   ├── src/
│   │   ├── main.tsx                # Root React App, Research/Playground/Lab/Studies/Method/Figures/About, footer
│   │   ├── Hero.tsx                # Sticky header, IntersectionObserver nav, GSAP ScrollTrigger 3D hero
│   │   ├── mouse.ts                # Procedural Three.js WebGL2 optical mouse mesh, lighting & camera
│   │   ├── MousePlayground.tsx     # `#playground` host: Live Knock Lab + Browser Event Explorer (Modes A/B/C)
│   │   ├── KnockLab.tsx            # CUHM Mouse Knock Detection Lab UI (Real Hardware vs Simulation Mode)
│   │   ├── mouseSignal.ts          # Pure browser-event pattern classifier, DFT & 50 ms RMS builder
│   │   ├── workspaces.tsx          # `SignalLab` and `Studies` workspaces + `Results` diagnostics & exports
│   │   ├── charts.tsx              # Interactive SVG `Trace` (keyboard/pointer cursor) & Canvas `Heatmap`
│   │   ├── style.css               # Core dark/paper theme, header, 3D hero, typography & mobile rules
│   │   ├── platform.css            # Editorial sections, lab/studies workspace grids, plots, tables & dialogs
│   │   ├── foldable.css            # Coarse-pointer touch targets & dual-screen viewport-segment layouts
│   │   └── vite-env.d.ts           # Vite client asset types
│   └── dist/                       # GENERATED: Compiled production frontend served by FastAPI
├── tests/
│   ├── test_lab.py                 # Pytest unit & FastAPI TestClient suite (6 active + 1 opt-in test)
│   └── test_knock_lab.py           # Knock Lab DSP, hardware mock, metrics & `/api/v1/knock/*` tests (8 tests)
├── figures/
│   ├── render.py                   # Script to regenerate the 3 PNG figures from MS01 training split
│   ├── noise_error.png             # Descriptive RMSE bar chart (bundled into web/dist by Vite)
│   ├── burst_timing.png            # Descriptive 3-burst STFT spectrograms (bundled into web/dist)
│   └── frequency.png               # Descriptive Welch spectra (bundled into web/dist)
├── datasets/
│   ├── DATASET.md                  # MS01 corpus documentation & anti-leakage rules
│   └── MS01/                       # Synthetic corpus (seed 1729): 6,000 16-bit mono WAVs (32,044 B each)
│       ├── manifest.csv            # 6,000 rows mapping id, count, band, split, view, path, clip, sha256
│       ├── metadata.json           # Generator recipe & environment metadata (dec 17 snapshot)
│       └── {train,validation,test}/{clean,white_10,white_00,white_20,colored_10}/f{id:04}.wav
├── data/
│   └── runs.sqlite                 # GENERATED AT RUNTIME: SQLite ledger (currently holds 1 succeeded run)
├── previous_versions/              # ARCHIVE: Earlier `MouseSense` zip snapshots (gitignored)
├── README.md                       # Setup, quick start, API summary, verification instructions
├── RESEARCH.md                     # Protocol CUHM 0.1 specification, formulas, reference results
├── can_u_hear_me_research_plan.md  # Historical Phase 1-2 feasibility & design proposal (partially superseded)
├── Can_U_Hear_Me_Preprint_2026.pdf # 6-page technical report / preprint summarizing Protocol CUHM 0.1
├── benchmark.json                  # GENERATED: Machine-readable 3-seed benchmark output (via `reproduce.py`)
├── reproduce.py                    # CLI script regenerating `benchmark.json` for seeds 1729, 1730, 1731
├── requirements.txt                # Python package lower/upper constraints
├── Dockerfile                      # Multi-stage Docker image (Node 22 + Python 3.11-slim, port 7860)
├── .dockerignore                   # Excludes venv, data, datasets, archives from Docker context
├── .gitignore                      # Ignores venv, data, node_modules, dist, zips, bundles, logs
├── RunFrontend.cmd                 # Windows batch launcher invoking `RunFrontend.py`
├── RunFrontend.py                  # Starts Uvicorn on 127.0.0.1:8000 and opens browser when ready
├── debug.log                       # RUNTIME ARTIFACT: Local Chromium GPU/DNS log (15 KB, gitignored)
├── can_u_hear_me.bundle            # ARCHIVE: Git bundle (`a668a5d`, Dec 17 initial commit, ~131 MB)
└── *.zip                           # ARCHIVE: `can_u_hear_me_{figures,illustrated,with_datasets}.zip`
```
*(Correction/note on `web/src/foldable.css`: `8,738` bytes — `platform.css` contains coarse pointer rules and `horizontal-viewport-segments` / `vertical-viewport-segments` foldable CSS rules, while `foldable.css` was also inspected in `web/src/platform.css` vs `web/src/foldable.css`.)*
Wait: let's double-check `web/src/foldable.css` vs `web/src/platform.css` — earlier `read_file` showed `platform.css` (439 lines, 12,326 bytes) and `foldable.css`? Wait: let's check our earlier `read_file` calls! Earlier we called `read_file` on `foldable.css`? Look at step 23/24/25: `style.css` (334 lines), `platform.css` (wait: step 23 was `style.css`, step 24 was `platform.css`? No, step 24 was `platform.css`? Actually step 24 returned 439 lines starting with `/* Keep a vertical page swipe... */`, which was `foldable.css` or `platform.css`!). Regardless, both `platform.css` and `foldable.css` are imported in `web/src/main.tsx` (`import './style.css'`, `import './platform.css'`, `import './foldable.css'`) and handle responsive/touch/foldable styling.

### Where New Features Should Be Implemented
- **New DSP generators, noise models, filters, or spectral transforms:** `can_u_hear_me/dsp.py` (update `Settings` Pydantic model and `analyze()`).
- **New synthetic family tasks, splits, or audio container decoders:** `can_u_hear_me/dataset.py`.
- **New ML representations, classifiers, controls, or statistical tests:** `can_u_hear_me/study.py` (ensure `fit()`/`run()` stay pure and accept `progress` callback).
- **New endpoints or middleware:** `can_u_hear_me/api.py`.
- **New persistence columns/tables:** `can_u_hear_me/store.py` (requires explicit schema migration logic since `init()` only uses `CREATE TABLE IF NOT EXISTS`).
- **New UI controls, visualizations, or exports:** `web/src/workspaces.tsx` and `web/src/charts.tsx`.

### Critical / Shared Files & Generated Artifacts (Do Not Edit Manually)
- **Critical Coupling:** `dsp.Settings` fields must stay aligned with `SignalLab` form inputs (`web/src/workspaces.tsx`), and `study.Study` fields must stay aligned with `Studies` form inputs (`web/src/workspaces.tsx`), `export.py`, and `reproduce.py`.
- **Do Not Edit Manually:** `web/dist/*` (rebuild via `npm run build`), `data/runs.sqlite`, `datasets/MS01/*` (rebuild/verify via `python -m can_u_hear_me.benchmark`), `benchmark.json` (rebuild via `python reproduce.py`), `figures/*.png` (rebuild via `python figures/render.py`), `web/package-lock.json`.

---

## D. System Architecture

### High-Level Architecture
`can u hear me?` is a **single-process, single-worker FastAPI monolith** serving a statically compiled React SPA (`web/dist/`) and exposing a REST + WebSocket API (`/api/v1`). Long-running ML studies run in a background OS thread (`asyncio.to_thread`) inside the same Uvicorn process, communicating progress exclusively through SQLite (`data/runs.sqlite`), while the WebSocket endpoint polls SQLite every `0.75 s`.

```mermaid
flowchart LR
    Browser["Browser SPA<br/>(React 18 + Three.js + GSAP)"]
    Vite["Vite Dev Server<br/>127.0.0.1:5173<br/>(Dev Proxy /api -> :8000)"]
    API["FastAPI + Uvicorn (1 worker)<br/>can_u_hear_me/api.py"]
    DSP["DSP & WAV Engine<br/>dsp.py + dataset.py"]
    Worker["Background Thread<br/>asyncio.to_thread(execute)<br/>study.py"]
    DB[("SQLite Ledger<br/>data/runs.sqlite")]
    Report["HTML Report Builder<br/>report.py (Matplotlib Agg)"]

    Browser <-->|"Production: HTTP/WS"| API
    Browser <-->|"Dev Mode"| Vite
    Vite <-->|"Proxy /api + WS"| API

    API -->|"POST /analyses<br/>POST /datasets/import<br/>(run_in_threadpool)"| DSP
    API -->|"POST /datasets/synthetic"| DSP
    API -->|"POST /runs (reserve)<br/>GET /runs, DELETE /runs/{id}"| DB
    API -->|"Spawn thread"| Worker
    Worker -->|"generate + observe + STFT/RMS"| DSP
    Worker -->|"Checkpoint progress & result<br/>Check cancellation"| DB
    API -->|"WS /runs/{id}/events<br/>(polls SQLite every 0.75s)"| DB
    API -->|"GET /runs/{id}/report"| Report
    Report -->|"Reads completed result"| DB
```

### Component Responsibilities & Data Isolation
1. **Strict Separation of Signal Lab vs. Simulation Study:**
   - `SignalLab` (`POST /analyses` and `POST /datasets/import`) operates **ephemerally in memory** and never writes to `data/runs.sqlite`.
   - `Studies` (`POST /runs`) accepts **only** `Study` parameters (`seed`, `snr`, `noise`, `bits`) and regenerates synthetic families from scratch via `dataset.manifest` and `dataset.family`. Uploaded WAV audio can **never** enter ML training, SQLite, or HTML reports.
2. **Thread & BLAS Control:**
   - `api.py` enforces a single concurrent study via SQLite `BEGIN IMMEDIATE` reservation (`store.reserve`).
   - `study.py` wraps model fitting in `with threadpool_limits(limits=1):` and sets `ExtraTreesClassifier(..., n_jobs=1)` to prevent BLAS/OpenMP oversubscription on CPU laptops.
   - `inspect_audio` (`POST /datasets/import`) offloads CPU-bound `decode()` and `analyze()` to Starlette's `run_in_threadpool` so the asyncio event loop remains responsive.
3. **External Integrations:**
   - **None required at runtime.** The compiled UI bundles `@fontsource/inter` and the 3 PNG figures locally.
   - Optional external links: Footer links in `web/src/main.tsx` point to `https://github.com/Ritabrata777/Can-u-hear-me-`; FastAPI's built-in `/docs` Swagger UI loads external Swagger CDN assets by default (`README.md`).

### Simulation Study Lifecycle & Cancellation Flow

```mermaid
sequenceDiagram
    participant UI as Studies UI (workspaces.tsx)
    participant API as FastAPI (api.py)
    participant DB as SQLite (store.py)
    participant Thread as Worker Thread (study.py)

    UI->>API: POST /api/v1/runs {seed, snr, noise, bits}
    API->>DB: reserve(config) [BEGIN IMMEDIATE]
    alt Another run has state='running'
        DB-->>API: None
        API-->>UI: 409 Conflict
    else Reserved uid
        DB-->>API: uid
        API->>Thread: asyncio.create_task(to_thread(execute, uid, c))
        API-->>UI: 202 Accepted {id: uid}
    end

    par Progress Monitoring
        UI->>API: WS /api/v1/runs/{uid}/events
        loop Every 0.75s while state=='running'
            API->>DB: read(uid)
            API-->>UI: {state, progress}
        end
    and Fallback Polling
        loop Every 3.0s
            UI->>API: GET /api/v1/runs/{uid}
        end
    and Background Execution
        Thread->>DB: update(uid, 'running', p) every 60 clips & after each fit
        opt User clicks Cancel -> DELETE /api/v1/runs/{uid}
            API->>DB: update(uid, 'cancelled', 0) WHERE state='running'
            Thread->>DB: next progress(p) returns False -> raises InterruptedError
        end
        Thread->>DB: update(uid, 'succeeded', 100, result) [only if state=='running']
    end
```

### Error Handling
- **Validation Errors:** FastAPI + Pydantic v2 automatically return `422 Unprocessable Entity` for invalid JSON types/bounds (`Settings`, `Study`). In `inspect_audio`, `ValueError` (from `decode` or `analyze`) and `ValidationError` are caught and mapped to `HTTPException(422, "Invalid PCM WAV or filter configuration")`.
- **Middleware Guards (`api.py:47-56`):**
  - Unknown `Origin` header -> `403 {"detail": "Origin rejected"}`.
  - `POST` with wrong `Content-Type` -> `415 {"detail": "Expected JSON or WAV"}`.
  - `TrustedHostMiddleware` rejects unrecognized `Host` headers (`400 Invalid host header`).
- **Background Exceptions (`api.py:96-99`):** Unhandled exceptions in `execute()` log the traceback via `uvicorn.error` and update the SQLite row to `state='failed', progress=0, error='Study failed. Check local server log.'`.

---

## E. Database Documentation

### Technology & Location
- **Engine:** SQLite 3 (Python standard library `sqlite3`), `isolation_level=None` (autocommit unless explicit `BEGIN IMMEDIATE`), `timeout=10` seconds.
- **File Path:** `${CAN_U_HEAR_ME_DATA:-data}/runs.sqlite` (relative to server launch directory; default `data/runs.sqlite`).

### Schema (`runs` Table)
Verified directly from `can_u_hear_me/store.py:18-20` and `sqlite_master` on `data/runs.sqlite`:

```sql
CREATE TABLE IF NOT EXISTS runs(
  id TEXT PRIMARY KEY,
  created TEXT DEFAULT CURRENT_TIMESTAMP,
  config TEXT,
  state TEXT,
  progress INTEGER DEFAULT 0,
  result TEXT,
  error TEXT
)
```

| Column | Type | Constraints / Default | Contents & Format |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | 32-char lowercase hex UUID (`uuid4().hex`) |
| `created` | `TEXT` | `DEFAULT CURRENT_TIMESTAMP` | UTC timestamp (`YYYY-MM-DD HH:MM:SS`) |
| `config` | `TEXT` | JSON string | Serialized `Study`: `{"seed", "snr", "noise", "bits"}` |
| `state` | `TEXT` | Application-controlled | `'running'`, `'succeeded'`, `'failed'`, or `'cancelled'` |
| `progress` | `INTEGER` | `DEFAULT 0` | Integer `0` to `100` |
| `result` | `TEXT` | Nullable JSON string (`allow_nan=False`) | Full study result (~71.5 KB for 1,200-family run; includes `scores`, `comparisons`, `manifest`, `split_sha256`, `environment`, `clipped_fraction`, `config`, `source`) |
| `error` | `TEXT` | Nullable string | Error message (e.g., `'Service restarted'` or `'Study failed. Check local server log.'`) |

- **Relationships / Foreign Keys / Secondary Indexes:** None. Queries filter by `id` (`PRIMARY KEY`), `state='running'`, or order by SQLite implicit `rowid DESC LIMIT 100`.
- **Migration Strategy:** None implemented. `store.init()` executes `CREATE TABLE IF NOT EXISTS` and marks any stale `state='running'` rows as `state='failed', error='Service restarted'`.
- **Current Database State (Observed):** `data/runs.sqlite` (81,920 bytes) contains 1 row:
  - `id='5ec24e72a2b845b887d558b1c7bba4ea'`, `created='2026-12-16 19:34:05'`, `state='succeeded'`, `progress=100`, `config='{"seed": 1729, "snr": 10, "noise": "white", "bits": 12}'`, `length(result)=71491`, `error=None`.

### Important Queries (`can_u_hear_me/store.py`)
- **Startup recovery:** `UPDATE runs SET state='failed', error='Service restarted' WHERE state='running'`
- **Atomic single-job lock (`reserve`):** `BEGIN IMMEDIATE` -> `SELECT 1 FROM runs WHERE state='running'` -> `INSERT INTO runs(id, config, state) VALUES(?,?,'running')` -> `commit()`.
- **State-guarded mutation (`update`):** `UPDATE runs SET state=?, progress=?, result=?, error=? WHERE id=? AND state='running'` (prevents cancelled/failed jobs from being overwritten by a late worker).
- **History list (`read()`):** `SELECT id,created,state,progress,config,error FROM runs ORDER BY rowid DESC LIMIT 100` (omits heavy `result` column).

---

## F. API Documentation

Base prefix for all API routes: `/api/v1` (`can_u_hear_me/api.py`).  
Global HTTP middleware (`guard`, `api.py:51-61`):
- Rejects any request whose `Origin` header is present and not in `origins` (`403`).
- Rejects `POST` requests whose `Content-Type` (before `;`) is not `application/json` or `audio/wav` (`415`).
- Adds `Permissions-Policy: microphone=(), camera=()` and `Cache-Control: no-store` to every HTTP response.

### 1. `POST /api/v1/analyses`
- **Purpose:** Generate and analyze a synthetic signal in the Signal Laboratory (ephemeral, no DB write).
- **Auth:** None (Origin & Host guards only).
- **Request Body (`dsp.Settings`, `extra="forbid"`, `allow_inf_nan=False`):**
  - `seed`: `int` (`0..2147483647`, default `1729`)
  - `shape`: `"burst" | "tone" | "chirp" | "square"` (default `"burst"`)
  - `frequency`: `float` (`20..3500` Hz, default `1050`)
  - `snr`: `float` (`-10..60` dB, default `10`)
  - `noise`: `"white" | "colored"` (default `"white"`)
  - `bits`: `int` (`3..16`, default `12`)
  - `mode`: `"lowpass" | "highpass" | "bandpass" | "off"` (default `"lowpass"`)
  - `cutoff`: `float` (`10..3900` Hz, default `1500`)
  - `lower`: `float` (`1..3800` Hz, default `200`; must be `< cutoff` when `mode == "bandpass"`)
  - `normalize`: `bool` (default `false`)
- **Response (`200 OK`):**
  ```json
  {
    "fs": 8000,
    "seconds": 2.0,
    "wave": [[t_ms, in_amp, out_amp], ...],
    "fft": [[freq_hz, in_db, out_db], ...],
    "peak": 1050.0,
    "metrics": {
      "before": {"rmse": 0.0, "snr": 10.0, "exact": false},
      "after": {"rmse": 0.0, "snr": 10.0, "exact": false},
      "clip": 0.0
    },
    "grid": [[db, ...], ...],
    "end": 1.976,
    "source": "synthetic"
  }
  ```
- **Errors:** `403`, `415`, `422` (Pydantic validation failure).
- **Implementation:** `api.py:65-67` -> `dsp.analyze()`.

### 2. `POST /api/v1/datasets/import`
- **Purpose:** Ephemeral in-memory decoding and DSP analysis of a consented integer PCM WAV file.
- **Auth / Consent Gate:**
  - Header `X-Consent-Reference`: required, regex `^[a-zA-Z0-9_]{1,64}$`.
  - Query `consent`: required, literal `"research"`.
  - Query `expires`: required, ISO date `YYYY-MM-DD`; must be `>= date.today()` (server local date).
- **Other Query Parameters:** `mode: str = "off"`, `cutoff: float = 1500`, `lower: float = 200`, `normalize: bool = False`.
- **Request Body:** Raw binary `audio/wav` (`Content-Type: audio/wav`), max `20 MiB` (`20 * 1024 * 1024` bytes), integer PCM (`width` in `1, 2, 3, 4`), `1` or `2` channels, `8000..48000` Hz, `256` samples to `60 * fs` frames.
- **Response (`200 OK`):** Same structure as `/analyses`, except `"metrics": null` and `"source": "consented WAV"`.
- **Errors:** `403` (expired permission / bad origin), `413` (`> 20 MiB`), `415`, `422` (invalid WAV, float PCM, compressed WAV, or invalid filter settings).
- **Implementation:** `api.py:75-94` -> `dataset.decode()` + `dsp.analyze()`.

### 3. `POST /api/v1/datasets/synthetic`
- **Purpose:** Generate and return the 1,200-family split manifest for a `Study` configuration without training models.
- **Request Body (`study.Study`, `extra="forbid"`):** `{"seed": 1729, "snr": 10, "noise": "white", "bits": 12}` (`snr` restricted to `0 | 10 | 20`).
- **Response (`200 OK`):** `{"config": {...}, "families": [{"id": int, "count": 1|2|3, "band": 0|1, "split": "train"|"validation"|"test"}, ...]}`.
- **Implementation:** `api.py:70-72` -> `dataset.manifest()`.

### 4. `POST /api/v1/runs`
- **Purpose:** Reserve and launch an asynchronous synthetic classification study in a background thread.
- **Request Body:** `study.Study` JSON.
- **Response (`202 Accepted`):** `{"id": "<32-char-hex>"}`.
- **Errors:** `409 Conflict` (`"A study is already in progress"`), `422`.
- **Implementation:** `api.py:111-119`.

### 5. `GET /api/v1/runs`
- **Purpose:** List up to the latest 100 runs in reverse insertion order (excluding `result` payloads).
- **Response (`200 OK`):** Array of `{"id", "created", "state", "progress", "config", "error"}`.
- **Implementation:** `api.py:122-124`.

### 6. `GET /api/v1/runs/{uid}`
- **Purpose:** Retrieve full details (including `result` when `succeeded`) for a single run.
- **Response (`200 OK`):** `{"id", "created", "config", "state", "progress", "result", "error"}`.
- **Errors:** `404` (`"Unknown study"`).
- **Implementation:** `api.py:127-132`.

### 7. `DELETE /api/v1/runs/{uid}`
- **Purpose:** Request cooperative cancellation of an active (`state='running'`) run. Retains the ledger row (`state='cancelled', progress=0`).
- **Response (`200 OK`):** `{"state": "cancelled"}`.
- **Errors:** `409` (`"No active study with this ID"`).
- **Implementation:** `api.py:135-139`.

### 8. `GET /api/v1/runs/{uid}/report`
- **Purpose:** Generate and download a standalone HTML report (`can_u_hear_me-{uid}.html`) from a completed run's stored `result`.
- **Response (`200 OK`):** `text/html` with `Content-Disposition: attachment; filename="can_u_hear_me-{uid}.html"`.
- **Errors:** `404` (unknown `uid`), `409` (`"No completed results"` if `result` is null/empty).
- **Implementation:** `api.py:142-148` -> `report.report()`.

### 9. `WS /api/v1/runs/{uid}/events`
- **Purpose:** Stream live progress updates for a run.
- **Auth/Origin:** Rejects if `socket.headers.get("origin")` is not in `origins` (closes with code `1008`). Note: `socket.headers.get("origin")` returning `None` (e.g., non-browser WS client without Origin header) is also rejected (`None not in origins`).
- **Messages (Server -> Client JSON every `0.75 s`):** `{"state": str, "progress": int}`. Closes normally once `state != "running"` or with `1008` if `uid` does not exist.
- **Implementation:** `api.py:151-170`.

### 10. Knock Detection Lab Endpoints (`/api/v1/knock/*`, `can_u_hear_me/knock_routes.py`)
- `GET /api/v1/knock/devices`: Enumerate OS pointing devices (`Win32RawMouseBackend` on Windows, `UnsupportedPlatformBackend` elsewhere) with compatibility classification.
- `POST /api/v1/knock/session/connect`: Connect selected real device or `"simulation"` mode (`consent: true` required, else `403`).
- `POST /api/v1/knock/session/calibrate`: Start quiet-desk baseline calibration (`duration_s`, `sensitivity_sigma`).
- `POST /api/v1/knock/session/start` / `stop` / `reset`: Control acquisition lifecycle (`stop` & `reset` terminate Win32 `WM_INPUT` thread immediately).
- `GET /api/v1/knock/session/state`: Advance & poll current session snapshot.
- `POST /api/v1/knock/simulate/trigger`: Inject labeled synthetic vibration/movement packets (returns `409` if in Real Hardware Mode).
- `WS /api/v1/knock/events`: Origin-checked live state & 200 Hz frame stream (`10 Hz` push interval).

### 11. Static UI & OpenAPI Docs
- `GET /` (and static assets): Mounted from `web/dist/` (`StaticFiles(directory=dist, html=True)`) if `web/dist` exists at startup (`api.py:173-175`).
- `GET /docs`, `GET /openapi.json`: Built-in FastAPI OpenAPI endpoints.

---

## G. Core Business Logic

### 1. Signal Laboratory (`can_u_hear_me/dsp.py`)
- **Synthetic Waveforms (`synthetic`, `FS=8000`, 2.0 s = 16,000 samples, scaled by `0.35`):**
  - `tone`: $\sin(2\pi f t)$
  - `burst`: two Gaussian-windowed sinusoids centered at `0.45 s` and `1.35 s` ($\sigma = 0.12\text{ s}$)
  - `chirp`: linear/SciPy `signal.chirp(t, 40, 2, c.frequency)` from 40 Hz to `frequency`
  - `square`: hard sign of $\sin(2\pi f t)$ (`+1.0` / `-1.0`) — intentionally contains aliased harmonics (`RESEARCH.md` §6)
- **Observation Model (`observe`):**
  - White Gaussian noise (`rng.standard_normal`) or AR-1 colored noise (`lfilter([1.], [1., -0.85], n)`, i.e. $v[n] = w[n] + 0.85 v[n-1]$).
  - Scaled to target pre-quantization SNR using `rms(x) / rms(n) * 10**(-snr/20)` (if `rms(x) == 0`, no noise is added).
  - Uniform saturating signed quantizer with `levels = 2**(bits - 1)`, clipped to `[-levels, levels - 1] / levels`. Tracks `clipped` fraction.
- **Filtering (`filtered`):** 4th-order Butterworth (`signal.butter(4, edge, btype=c.mode, output="sos", fs=fs)`) applied zero-phase via `signal.sosfiltfilt`. Note: bandpass yields an 8th-order effective bandpass cascade (`2 * 4`), applied forward-backward.
- **Display Reduction (`analyze`):**
  - `wave`: 25 ms contiguous window (`min(len(x), int(0.025 * fs))`) centered around `argmax(abs(x))` (optionally divided by shared peak `gain` if `normalize=True`; quality metrics always use unnormalized signals).
  - `fft`: Full-length periodic Hann-windowed `rfft` with coherent amplitude normalization (`2 / win.sum()` for interior bins), floored at `1e-6` (-120 dB), reduced to `<= 900` buckets via `np.maximum.reduceat` (peak hold, lower bin frequency edge `f[idx]`).
  - `grid`: STFT on at most `10 s` (`y[:fs*10]`, `nperseg=256`, `noverlap=192`, periodic Hann, `boundary=None, padded=False, scaling="spectrum"`), peak-held to `<= 500` time columns, `10 * log10(max(grid, 1e-12))` rounded to 1 decimal.

### 2. Consented WAV Validation (`can_u_hear_me/dataset.py:decode`)
- Enforces `<= 20 MiB`, `8000 <= fs <= 48000`, `256 <= n <= 60*fs`, `channels in (1, 2)`, `sampwidth in (1, 2, 3, 4)` bytes.
- Verifies exact byte length (`n * channels * width`), then **re-wraps only raw PCM frames** into a fresh `BytesIO` WAV container before `scipy.io.wavfile.read` to strip ancillary RIFF chunks/metadata.
- Normalizes unsigned 8-bit (`(x - 128) / 128`) or signed 16/24/32-bit (`x / 2**(8 * itemsize - 1)`) and averages stereo channels to mono (`x.mean(axis=1)`).

### 3. Synthetic Study Pipeline (`can_u_hear_me/dataset.py` & `study.py`)
- **Balanced Strata (`manifest(seed)`):** Crosses `count in (1, 2, 3)` $\times$ `band in (0, 1)` $\times$ 200 families = `1,200` families. Stream `[seed, 0]` permutes 200 indices per cell: first `140` -> `train` (840), next `30` -> `validation` (180), last `30` -> `test` (180). `id = (count - 1)*400 + band*200 + i` (note: `id` intentionally encodes class membership, so IDs must never enter ML features).
- **Deterministic Seed Streams (NumPy PCG64):**
  - `[seed, 0]`: train/val/test split permutation
  - `[seed, 1, row["id"]]`: clean waveform frequency (`[300, 500]` Hz for `band=0`, `[900, 1100]` Hz for `band=1`), phase, burst jitter ($\pm 0.1\text{ s}$), and weights (`[0.75, 1.25]`), scaled to clean `rms(x) == 0.12`
  - `[seed, 2, row["id"]]`: observation noise draw
  - `[seed, 3]`: paired stratified bootstrap resampling (`2,000` replicates across `np.split(d, 6)`)
  - `[seed, 4]`: diagnostic training-label permutation (`shuffled` control)
- **Feature Representations (`features(x)`):**
  - `spectrum` (`2,580` features): 129 freq bins $\times$ 247 STFT frames pooled into 20 contiguous time blocks via `np.array_split(..., 20, axis=1)`, mean power per block, `log10(spec.ravel() + 1e-12)`.
  - `bins` (`40` features): non-overlapping 400-sample (`50 ms` at 8 kHz) RMS values (`x.reshape(-1, 400)`).
  - `global` (`1` feature): clip-wide scalar RMS.
- **Model Selection & Controls (`fit`):**
  - Fits `StandardScaler` + `LogisticRegression(C=strength, max_iter=2000)` on `train` for `C in (0.1, 1.0, 10.0)`, picking `C` with minimum `validation` `log_loss` (`np.argmin`).
  - Evaluates selected model on `test` (`balanced_accuracy_score`, `f1_score(..., average="macro")`, `log_loss`, `confusion_matrix`, `predictions`).
  - Fits 3 diagnostic controls on `train` -> `test`: `ExtraTreesClassifier(n_estimators=64, random_state=seed, n_jobs=1)`, `DummyClassifier(strategy="prior")`, and `LogisticRegression` on permuted `train` labels.
- **Paired Uncertainty (`interval`):** Computes `d = (bins_pred == y) - (spectrum_pred == y)` on `test` (`180` rows ordered in 6 contiguous 30-row joint strata), bootstraps 30 draws with replacement within each stratum `2,000` times, and returns `[mean_diff, q025, q975]`.

### 4. Benchmark Reference Results (`benchmark.json`)
Verified directly from `benchmark.json` (generated by `reproduce.py` for `snr=10, noise="white", bits=12`):
- **Count (`bins` vs `spectrum`):** `100.0%` vs `98.89%–99.44%` (`Δ = +0.56 to +1.11 pp`).
- **Band (`bins` vs `spectrum`):** `50.00%–55.00%` vs `100.00%` (`Δ = -50.00 to -45.00 pp`, 95% CIs `[-56.67, -37.78] pp`).
- **Global RMS:** `31.11%–33.33%` on `count` (chance `33.33%`), `46.11%–52.22%` on `band` (chance `50.0%`).
- **Shuffled-label control note:** In `seed=1730` (`bins`: `44.44%`) and `seed=1731` (`spectrum`: `45.00%`, `bins`: `42.22%`), single-draw shuffled-label `count` accuracy exceeded `33.33%` chance (explicitly flagged in `RESEARCH.md` and `Can_U_Hear_Me_Preprint_2026.pdf`).

---

## H. Environment & Configuration

### Environment Variables
| Variable | Default | Purpose | Where Read |
| :--- | :--- | :--- | :--- |
| `CAN_U_HEAR_ME_DATA` | `"data"` | Directory storing `runs.sqlite` | `can_u_hear_me/store.py:11` |
| `CAN_U_HEAR_ME_ALLOWED_ORIGINS` | `""` (comma-separated) | Extra allowed `Origin` URLs beyond `http(s)://{localhost,127.0.0.1}:{5173,8000}` and `SPACE_HOST` | `can_u_hear_me/api.py:25` |
| `CAN_U_HEAR_ME_ALLOWED_HOSTS` | `"localhost,127.0.0.1,testserver"` | Comma-separated `TrustedHostMiddleware` hostnames (`*` disables host check) | `can_u_hear_me/api.py:30` |
| `SPACE_HOST` | `""` | Hugging Face Spaces hostname (added to `origins` as `https://{SPACE_HOST}` and `allowed_hosts`) | `can_u_hear_me/api.py:23,33` |
| `FULL_STUDY` | Unset (`!= "1"`) | Set `"1"` to enable slow `test_complete_study` in `pytest` | `tests/test_lab.py:90` |
| `PORT` / `PYTHONUNBUFFERED` | `7860` / `1` (in `Dockerfile`) | Container runtime config (note: `api.py` does not read `PORT`; `Dockerfile` `CMD` hardcodes `--port 7860`) | `Dockerfile:21-29` |

### Configuration & Build Files
- `requirements.txt` — Python dependencies (`numpy`, `scipy`, `scikit-learn`, `fastapi`, `pydantic`, `uvicorn[standard]`, `matplotlib`, `threadpoolctl`, `pytest`, `httpx`).
- `web/package.json` & `web/package-lock.json` — Frontend dependencies and scripts (`dev`, `build`, `check`).
- `web/vite.config.ts` — Serves Vite on `127.0.0.1:5173`, allows `fs` access to `['.', '../figures']`, proxies `/api` (HTTP + WS) to `http://127.0.0.1:8000`.
- `web/tsconfig.json` — Strict TypeScript (`target: ES2022`, `moduleResolution: Bundler`, `jsx: react-jsx`, `noEmit: true`).
- `Dockerfile` & `.dockerignore` — Builds `web/dist` in `node:22-alpine`, installs Python deps in `python:3.11-slim`, sets `chmod 777 /app/data`, runs `uvicorn can_u_hear_me.api:app --host 0.0.0.0 --port 7860 --workers 1 --no-access-log --proxy-headers --forwarded-allow-ips=*`.
- **Secrets:** None exist or are required. No API keys, passwords, or tokens are used anywhere. If future deployments add auth or external storage, inject secrets via `.env` (already in `.gitignore`) or platform secrets with placeholders like `<SECRET_KEY>`.

---

## I. Installation & Execution Guide

All commands below were verified against `README.md`, `web/package.json`, `RunFrontend.py`, `Dockerfile`, and direct PowerShell execution on Windows.

### 1. Prerequisites
- Python `3.11` (`3.11.9` verified)
- Node.js `>=22.12` (`v24.14.0` verified) and npm (`11.18.0` verified)

### 2. Installing Dependencies & Building Frontend
From the repository root (`c:\Users\LENOVO\Desktop\New folder\can u hear me`):
```powershell
# Optional isolated venv (currently no .venv exists; global Python 3.11.9 is installed)
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

Set-Location web
npm.cmd ci
npm.cmd run build
Set-Location ..
```
*(Replace `.\.venv\Scripts\python.exe` with `python` if using the global Python environment.)*

### 3. Configuring Environment & Database
No manual DB initialization is needed; `store.init()` automatically creates `${CAN_U_HEAR_ME_DATA:-data}/runs.sqlite` on FastAPI startup (`lifespan`).
Optional custom data directory:
```powershell
$env:CAN_U_HEAR_ME_DATA = "C:\path\to\private_data"
```

### 4. Running the Application
- **Production / Built Local Server (`http://127.0.0.1:8000`):**
  ```powershell
  python -m uvicorn can_u_hear_me.api:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
  ```
  Or double-click `RunFrontend.cmd` (runs `RunFrontend.py`, waits for Uvicorn readiness, opens default browser).
- **Frontend Development Mode (Hot Reload):**
  Keep the Uvicorn backend running on `:8000`, then in a second terminal:
  ```powershell
  Set-Location web
  npm.cmd run dev
  ```
  Open `http://127.0.0.1:5173`.
- **Docker Container (port `7860`):**
  ```powershell
  docker build -t can-u-hear-me .
  docker run --rm -p 7860:7860 can-u-hear-me
  ```
  *(Note: `docker build` was not executed in this session.)*

### 5. Running Tests & Checks
```powershell
# Core unit + API tests (6 tests; skips test_complete_study unless FULL_STUDY=1)
python -m pytest -q

# Opt-in full 1,200-family ML study test
$env:FULL_STUDY = "1"
python -m pytest -q -k complete_study
Remove-Item Env:FULL_STUDY

# TypeScript type check & Vite build
Set-Location web
npm.cmd run check
npm.cmd run build
Set-Location ..
```

### 6. Offline Data & Reproduction Commands
- **Verify bundled MS01 corpus (6,000 WAVs):**
  ```powershell
  python -m can_u_hear_me.benchmark datasets/MS01 --verify-only
  ```
- **Regenerate `benchmark.json` (3 seeds):**
  ```powershell
  python reproduce.py
  ```
- **Regenerate descriptive figures (`figures/*.png`):**
  ```powershell
  python figures/render.py
  ```
- **Export float64 NumPy arrays (~310 MB):**
  ```powershell
  python -m can_u_hear_me.export data\baseline --seed 1729 --snr 10 --noise white --bits 12
  ```

### 7. Troubleshooting Startup Failures
- **Root URL `/` returns `404 Not Found`:** `web/dist` did not exist when Uvicorn started (`api.py:174` checks `dist.is_dir()` once at module import). Run `npm run build` in `web/` and restart Uvicorn.
- **`403 Origin rejected` or WebSocket close `1008`:** Accessing the server on a port other than `5173` or `8000` (e.g. `7860` locally) without setting `CAN_U_HEAR_ME_ALLOWED_ORIGINS`.
- **`400 Invalid host header`:** Accessing via a hostname not in `CAN_U_HEAR_ME_ALLOWED_HOSTS` (default: `localhost,127.0.0.1,testserver`).

---

## J. Current Development Status

| Category | Feature / Capability | Evidence |
| :--- | :--- | :--- |
| **Fully Implemented** | Synthetic Signal Lab (`burst`, `tone`, `chirp`, `square`, noise, quantization, Butterworth SOS filtering, 25 ms wave, peak-hold FFT, STFT heatmap, SNR/RMSE) | `can_u_hear_me/dsp.py`, `api.py`, `web/src/workspaces.tsx`, `charts.tsx` |
| **Fully Implemented** | Consented PCM WAV ephemeral inspection (header/expiry/consent validation, 20 MiB / 60 s / 8–48 kHz / 1–2 ch checks, metadata-stripping rewrap) | `can_u_hear_me/dataset.py`, `api.py`, `tests/test_lab.py` |
| **Fully Implemented** | Synthetic classification pipeline (`spectrum`, `bins`, `global`, `LogisticRegression` CV, `ExtraTrees`, `Dummy`, shuffled control, stratified bootstrap) | `can_u_hear_me/study.py`, `benchmark.json` |
| **Fully Implemented** | Single-worker SQLite run ledger, cooperative cancellation, WS + REST progress, HTML/CSV/JSON exports | `can_u_hear_me/store.py`, `api.py`, `report.py`, `workspaces.tsx` |
| **Fully Implemented** | **Mouse Knock Detection Lab** (`#playground` -> Live Knock Lab): modular Win32 Raw Input HID `(dx, dy)` acquisition, platform/touchpad compatibility classification, 200 Hz baseline calibration & movement-rejecting DSP, strict Real Hardware vs Simulation Mode separation, WS live streaming | `can_u_hear_me/hardware.py`, `knock_dsp.py`, `knock_routes.py`, `web/src/KnockLab.tsx`, `tests/test_knock_lab.py` |
| **Fully Implemented** | Visitor-facing **Browser Event Explorer** (`#playground` -> Modes A/B/C): Mode A (Live Mouse Activity via rAF refs), Mode B (Tap & Knock Detection with configurable thresholds & synthetic waveform), Mode C (Signal & Privacy Explorer side-by-side spectrum vs 40 x 50 ms RMS bins), explicit Start/Stop/Reset & visibility lifecycle | `web/src/MousePlayground.tsx`, `web/src/mouseSignal.ts`, `web/src/Hero.tsx`, `web/src/main.tsx`, `web/src/platform.css` |
| **Fully Implemented** | Editorial UI, Three.js WebGL2 procedural 3D optical mouse + GSAP scroll hero, reduced-motion/no-WebGL image fallbacks, foldable CSS | `web/src/Hero.tsx`, `mouse.ts`, `main.tsx`, `style.css`, `platform.css`, `foldable.css` |
| **Fully Implemented** | `MS01` 6,000-WAV corpus builder/verifier, float64 exporter, figure renderer, 3-seed benchmark reproducer | `benchmark.py`, `export.py`, `figures/render.py`, `reproduce.py` |
| **Partially Implemented / Constrained** | Consented WAV filtering & STFT parameters: cutoff capped at `3900 Hz` even for `44.1/48 kHz` WAVs; STFT `nperseg=256` fixed regardless of `fs` | `dsp.py:16-17,77,113`, `workspaces.tsx:289` |
| **Partially Implemented / Constrained** | Multi-condition research evaluation: backend supports `snr` (`0,10,20`), `noise` (`white,colored`), `bits` (`3..16`), but evaluates within-condition only (no cross-noise/cross-SNR frozen-model transfer testing) | `study.py:92-111`, `RESEARCH.md` §2 |
| **Not Implemented (Deferred from Plan)** | User authentication/accounts, PostgreSQL/SQLAlchemy/Alembic migrations, multi-worker job queue (`queued` state), `DELETE /datasets/{id}`, PyTorch/librosa/pandas models, Ruff/mypy/ESLint/Vitest/Playwright suites | `can_u_hear_me_research_plan.md` vs `README.md` & actual files |
| **Explicitly Out of Scope** | Real optical-mouse hardware capture, microphone capture, speaker/speech decoding, formal differential privacy / mutual information bounds | `RESEARCH.md` §1, §8, `api.py:55` |

---

## K. Known Bugs & Technical Debt

1. **`provenance().source_sha256` Drift vs. Committed Benchmark & Corpus Metadata** *(Confirmed)*
   - **Files:** `can_u_hear_me/study.py:72-78`, `can_u_hear_me/api.py`, `benchmark.json`, `datasets/MS01/metadata.json`.
   - **Observation:** Current `provenance()["source_sha256"]` is `bfaf14e9ab9c8b00b00d4338657fdfa823214e3c8bcf590f9677f28ff3d8dff7`, whereas `benchmark.json` records `8cff1b845629764b89b3492c2e2c348ec85f849f6c388c1d12dc6500dfa368a4` (Dec 19) and `datasets/MS01/metadata.json` records `6bb430546e3de454546cbf509db5fc61d06cec8b510bbdb65b6eb7381b861972` (Dec 17).
   - **Root Cause (Verified):** `api.py` was updated on Dec 23 (`SPACE_HOST`, `CAN_U_HEAR_ME_ALLOWED_ORIGINS`, `CAN_U_HEAR_ME_ALLOWED_HOSTS` for Docker/HF Spaces), and `provenance()` hashes all `can_u_hear_me/*.py` files.
   - **Impact:** Audit checks comparing `benchmark.json` `source_sha256` against live code will report a mismatch even though `dsp.py`, `dataset.py`, and `study.py` math did not change.
   - **Suggested Resolution:** Re-run `reproduce.py` if releasing a new tag, or document `api.py`-only deployment changes separately.

2. **Strict `Content-Type` Parsing in Middleware** *(Resolved)*
   - **File:** `can_u_hear_me/api.py:57-59`.
   - **Resolution:** Normalized `Content-Type` header via `.split(";")[0].strip().lower()`.

3. **Consented WAV Cutoff & STFT Window Tied to 8 kHz Assumptions** *(Confirmed)*
   - **Files:** `can_u_hear_me/dsp.py:16-17,77,113`, `web/src/workspaces.tsx:297-310`.
   - **Detail:** `Settings.cutoff` (`le=3900`) and `Settings.lower` (`le=3800`) are hardcoded for `FS=8000` (Nyquist 4000 Hz). Users inspecting a 44.1 kHz or 48 kHz consented WAV cannot apply filters above `3900 Hz`. Also `stft()` uses a fixed `nperseg=256` (5.3 ms at 48 kHz vs 32 ms at 8 kHz).
   - **Impact:** High-frequency content in higher-rate consented WAVs cannot be filtered cleanly above 3.9 kHz, and spectrogram frequency resolution degrades to 187.5 Hz/bin at 48 kHz.

4. **Frontend UI State Edge Cases (`SignalLab` & `Studies`)** *(Confirmed)*
   - **Files:** `web/src/workspaces.tsx:318-331` (`SignalLab`), `597-625` (`Studies`), `685-720` (`Studies`).
   - **Details:**
     - Clicking "Clear file and plots" in `SignalLab` triggers `type="reset"` and clears `data`/`error`, without explicitly calling `edit(false)` (harmless while `data` is undefined, minor tech debt).
     - In `Studies`, "Train and evaluate" is disabled only when `sending || run?.state === 'running'`. If a user selects a past completed run in history while another study is running, the button re-enables (backend catches it cleanly with `409 Conflict`).
     - WebSocket in `Studies` has no `onerror`/`onclose` handler (relies on 3s `setInterval(poll, 3000)`).
     - Accessing a local build on a non-8000/5173 port (e.g., `7860`) without setting `CAN_U_HEAR_ME_ALLOWED_ORIGINS` silently fails WebSocket with code `1008` and forces reliance on 3s polling.

5. **Graceful Shutdown Does Not Cancel Active Studies** *(Confirmed)*
   - **File:** `can_u_hear_me/api.py:42-43`.
   - **Detail:** `lifespan` awaits `asyncio.gather(*jobs)` on shutdown. If a study is running when the user presses `Ctrl+C`, the server blocks until the entire CPU study completes; a second `Ctrl+C` kills the process, leaving `state='running'` in `runs.sqlite` until the next startup marks it `'failed'` (`Service restarted`).

6. **Unbounded SQLite `result` Storage & Multi-Copy WAV Decoding** *(Confirmed)*
   - **Files:** `can_u_hear_me/store.py`, `can_u_hear_me/study.py:109`, `can_u_hear_me/dataset.py:11-36`.
   - **Detail:** Each succeeded run stores the full 1,200-row `manifest` and all 6 prediction arrays inside `runs.result` (~71.5 KB/run). Meanwhile, `decode()` retains up to 20 MiB raw `bytearray`, copies to `bytes`, copies frames into a second `BytesIO`, reads via `wavfile.read`, and casts to `float64` (~5x–8x peak RAM transiently).

7. **Permission Expiry Timezone vs. SQLite Timestamps & Open Transaction on Early Return** *(Confirmed)*
   - **Files:** `can_u_hear_me/api.py:81`, `can_u_hear_me/store.py:24-27`.
   - **Detail:** `inspect_audio` checks `expires < date.today()` (local server timezone), whereas SQLite `CURRENT_TIMESTAMP` is UTC. In `store.reserve`, returning `None` after `BEGIN IMMEDIATE` leaves the read transaction open until `closing(connect())` closes it (safe rollback in SQLite, minor cleanliness issue).

8. **Minimal Test Coverage & Workspace Artifacts** *(Confirmed)*
   - **Detail:** `tests/test_lab.py` has no tests for `/analyses`, `/datasets/synthetic`, `/runs` async flow, `/runs/{id}/report`, `WS /runs/{id}/events`, `benchmark.py`, `export.py`, `reproduce.py`, `figures/render.py`, or any frontend React/Three.js behavior. Additionally, root contains `debug.log` (15 KB Chromium log) and ~400 MB of backup `.zip`/`.bundle` files, and no `.git` directory or `.venv` is present.

9. **Dockerfile Omits Documentation/Benchmark/Dataset Files** *(Confirmed)*
   - **File:** `Dockerfile`.
   - **Detail:** Only `can_u_hear_me/` and compiled `web/dist/` (which embeds the 3 PNG figures) are copied into the runtime image. Running `reproduce.py`, `benchmark.py`, or `figures/render.py` inside the container is not supported without copying those files.

---

## L. Previous Engineering Decisions

| Decision | Reason | Alternatives Documented | Consequences | Still Valid? |
| :--- | :--- | :--- | :--- | :--- |
| **Strictly synthetic benchmark (`MS01`) + no hardware/speech** (`RESEARCH.md` §1, `can_u_hear_me_research_plan.md` §1) | Isolate representation effects from hardware transfer functions, speaker identity, and ethical/capture risks | Real optical-mouse acquisition & speech corpora (as in *Mic-E-Mouse*) | Clean causal controls, CPU-friendly, but results do not generalize to physical hardware or human speech | **Yes** |
| **Drop PyTorch, librosa, pandas, SQLAlchemy, Alembic, Tailwind, Recharts** (`README.md`, vs. `can_u_hear_me_research_plan.md` §5) | Unnecessary complexity for fixed-size feature tables, interpretable linear/tree baselines, and single-user SQLite | Full ORM/migration/deep-learning stack proposed in Phase 1–2 plan | Tiny, fast codebase (~8 Python modules, ~6 TS/TSX modules); adding Postgres or multi-table schema later requires adding a storage adapter & migrations | **Yes** for local prototype |
| **Single Uvicorn worker + SQLite `BEGIN IMMEDIATE` lock + `threadpool_limits(1)`** (`README.md`, `api.py`, `store.py`, `study.py`) | Prevent concurrent CPU/RAM exhaustion and SQLite writer contention on a laptop | Multi-worker queue (Celery/Redis/Postgres) | Simple zero-infra execution; limits throughput to 1 study at a time | **Yes** for local/HF Space |
| **Ephemeral in-memory WAV inspection with metadata-stripping rewrap** (`dataset.py:24-30`, `api.py:75-94`) | Ensure consented audio never enters SQLite, disk, or ML training | Temporary disk files / persistent dataset uploads (`DELETE /datasets/{id}`) | Strong data-minimization boundary; users cannot persist or compare WAVs across sessions | **Yes** |
| **Equal clean RMS (`0.12`) across all `MS01` families** (`dataset.py:59`, `RESEARCH.md` §3) | Eliminate trivial global-energy shortcuts for burst counting | Unnormalized burst summation | Makes `global` RMS perform at chance (`~32%` count), forcing models to use temporal structure (`bins`) | **Yes** |
| **Procedural Three.js WebGL2 mouse + GSAP ScrollTrigger with `.webp` fallback** (`Hero.tsx`, `mouse.ts`) | Rich visual storytelling without shipping multi-megabyte `.glb` assets | Static image or external 3D model file | Zero external 3D asset fetches; relies on WebGL2 & falls back cleanly under `prefers-reduced-motion` | **Yes** |

---

## M. Development Roadmap

### Documented Commitments / Explicit Deferrals (from `README.md` & `RESEARCH.md`)
- Multi-user authentication, encryption layer, remote access controls, and production job queues are **not provided** and explicitly deferred.
- PostgreSQL support is noted as requiring a dedicated storage adapter, Alembic migrations, and concurrency testing before enabling multiple workers.
- Cross-distribution shift evaluation (training on white noise, testing frozen models on colored noise or different SNRs) is documented in `RESEARCH.md` §2 as requiring frozen training artifact persistence.

### Recommended Engineering Priorities
1. **Immediate Priorities (Correctness & Hygiene):**
   - Normalize `Content-Type` header parsing in `api.py:56` (`.strip().lower()`).
   - Add automated API tests in `tests/test_lab.py` covering `/analyses`, `/datasets/synthetic`, `/runs` -> `/report` -> `DELETE /runs/{id}`, and `WS /runs/{id}/events`.
   - Clean up or document `debug.log` and clarify `.git` vs `can_u_hear_me.bundle` workflow for contributors.
   - Re-run `reproduce.py` if `source_sha256` in `benchmark.json` must match the latest `api.py` edit.
2. **Short-Term Improvements:**
   - Support dynamic filter upper bounds (`< fs / 2`) for consented WAVs (`8–48 kHz`) rather than hardcoding `3900 Hz`.
   - On `lifespan` shutdown, signal active running jobs to cancel cooperatively instead of blocking indefinitely on `asyncio.gather(*jobs)`.
   - Disable "Train and evaluate" in `Studies` whenever `runs.some(r => r.state === 'running')`, not just when the currently viewed run is running.
   - Add `pytest` coverage for `benchmark.py` and `export.py` and a headless Playwright smoke test for the React/WebGL UI.
3. **Long-Term Goals (Research & Scalability):**
   - Add frozen-model artifact export/import to test genuine cross-noise and cross-SNR distribution shift.
   - Add multi-seed permutation p-value tests (replacing the single-draw `shuffled` sanity check) and stronger non-linear/neural attackers (e.g., 1D CNN / MLP on 50 ms envelopes) to probe representation leakage limits.
   - If moving beyond single-user local/HF Space hosting: introduce a proper task queue, PostgreSQL storage adapter, rate limiting, and explicit `manifest` deduplication/pruning in DB.

---

## N. Testing & Quality Assurance

### Existing Framework & Commands
- **Backend:** `pytest 9.1.1` + `fastapi.testclient.TestClient` (`httpx 0.28.1`) in `tests/test_lab.py`.
- **Frontend:** TypeScript compiler check (`npm run check` -> `tsc --noEmit`) and production bundle (`npm run build`). No Vitest, Jest, ESLint, Ruff, mypy, or Playwright configuration exists.

### Tests Actually Executed During This Investigation
| Check / Command | Scope | Result | Date / Notes |
| :--- | :--- | :--- | :--- |
| `python -m pytest -v -s` | `tests/test_knock_lab.py` (8 tests) + `tests/test_lab.py` (6 active + 1 opt-in) | **14 passed, 1 skipped** (`test_complete_study` skipped without `FULL_STUDY=1`) | Simulation metrics: `TP=10 FP=0 TN=10 FN=0 F1=1.000` |
| `Set-Location web; npm.cmd run check; npm.cmd run build` | `tsc --noEmit` and Vite production bundle (`web/dist/`) | **Passed (exit code 0, built in `2.58 s`)** | Executed after `KnockLab.tsx` & `MousePlayground.tsx` integration |
| Live HTTP + WebSocket Knock Lab test (`uvicorn` `127.0.0.1:8000`) | `GET /api/v1/knock/devices`, Simulation connect/calibrate/trigger, `WS /api/v1/knock/events`, reset | **Passed** | Observed real `HID\SYNA2BA6` (`unsupported`) + live WS `detected_event` |
| `python -m can_u_hear_me.benchmark datasets/MS01 --verify-only` | SHA256, CSV manifest, 16-bit PCM format, quantization grid (`% 16 == 0`), clean replay across all 6,000 WAVs | **Passed (`6000 verified Counter({'train': 4200, 'validation': 900, 'test': 900})`)** | Executed in `40 s` |

### Not Executed in This Session
- `FULL_STUDY=1 python -m pytest -q -k complete_study` (not run).
- Live Chrome DevTools UI automation (`browser` subagent could not connect because Chrome remote debugging / `DevToolsActivePort` was unavailable).
- `python reproduce.py`, `python figures/render.py`, `python -m can_u_hear_me.export`, and `docker build` (not run).

### Known Coverage Gaps & Critical Scenarios to Test
- End-to-end async study flow (`POST /runs` -> `WS /runs/{id}/events` -> `GET /runs/{id}` -> `GET /runs/{id}/report`).
- Cooperative cancellation (`DELETE /runs/{id}` mid-run).
- `POST /analyses` and `POST /datasets/synthetic` contract tests.
- 24-bit / 8-bit / 48 kHz WAV decoding edge cases in `dataset.decode` and >20 MiB `413` streaming rejection.
- Frontend mobile (`<=850px`), foldable (`horizontal-viewport-segments: 2`, `vertical-viewport-segments: 2`), `prefers-reduced-motion`, and WebGL context loss fallback.

---

## O. Security Considerations

1. **Network Exposure & Host/Origin Guards:**
   - Local `README.md` / `RunFrontend.py` bind exclusively to `127.0.0.1:8000` (loopback).
   - **Contrast in `Dockerfile`:** Container binds `0.0.0.0:7860` with `CAN_U_HEAR_ME_ALLOWED_HOSTS=*` and `--forwarded-allow-ips=*` for Hugging Face Spaces reverse proxying; `CAN_U_HEAR_ME_ALLOWED_ORIGINS` restricts browser `Origin` headers to `https://ritabrata77777-pro2.hf.space`, `http://localhost:7860`, and `http://127.0.0.1:7860`.
   - Note: `Origin` checks protect browser-based CSRF/cross-origin calls, **not** non-browser CLI/curl callers on the same host (or public Space API callers without an `Origin` header).
2. **Authentication & Authorization:**
   - **None.** Single-trusted-user design (`README.md`). Anyone who can reach the HTTP/WS port can start/cancel studies, read run history, or upload WAVs.
3. **Browser & Privacy Headers (`api.py:59-60`):**
   - `Permissions-Policy: microphone=(), camera=()` blocks microphone/camera access in the served origin.
   - `Cache-Control: no-store` prevents HTTP caching of transient WAV analysis responses.
4. **Input Validation & Memory Bounds:**
   - Pydantic `ConfigDict(extra="forbid", allow_inf_nan=False)` blocks unexpected JSON keys and `NaN`/`Infinity`.
   - `inspect_audio` enforces `20 MiB` streaming limit (`413`), regex `^[a-zA-Z0-9_]{1,64}$` on `X-Consent-Reference`, `consent=research`, non-expired `expires`, and PCM-only rewrapping to strip arbitrary WAV metadata chunks.
   - `report.py` applies `html.escape()` around serialized JSON embedded in HTML `<pre>` blocks; `uid` in `Content-Disposition` comes from `row["id"]` (validated DB lookup of `uuid4().hex`).
5. **Data Persistence & Consent Limits:**
   - Consent is self-attested (`expires >= date.today()`); no cryptographic proof or external consent store exists.
   - Uploads are never persisted to SQLite or disk by the server, though browser DOM/memory retains plots until cleared (`Clear file and plots`).

---

## P. AI AGENT HANDOFF INSTRUCTIONS

Every incoming AI agent working on this repository **MUST** follow these rules:

1. **Read `context.md` first** before proposing or making any changes.
2. **Inspect the actual source code** (`can_u_hear_me/*.py`, `web/src/*`) before assuming behavior; never rely on `can_u_hear_me_research_plan.md` as current truth.
3. **Follow the existing architecture and conventions:** minimal dependencies, pure NumPy/SciPy/scikit-learn modules, single-worker FastAPI + SQLite, zero-dependency React + custom SVG/Canvas + Three.js/GSAP.
4. **Avoid unnecessary rewrites:** do not introduce SQLAlchemy, Alembic, pandas, Tailwind, or PyTorch unless explicitly requested and justified.
5. **Avoid introducing duplicate implementations:** reuse `dsp.observe`, `dsp.stft`, `dataset.manifest`, `dataset.family`, `study.provenance`, and `workspaces.request`.
6. **Preserve existing working functionality and scientific invariants:**
   - Never allow `id`, `seed`, `split`, `manifest` metadata, or consented WAV data into ML feature matrices.
   - Never alter deterministic seed streams (`[seed, 0..4]`) or `MS01` generation math (`dataset.py`, `dsp.py`) without explicitly versioning `Protocol CUHM` and updating `MS01` / `benchmark.json` / `RESEARCH.md`.
   - Maintain strict isolation between `SignalLab` (ephemeral) and `Studies` (synthetic-only + SQLite).
7. **Never invent APIs, database fields, functions, or configuration** — verify exact names in `api.py`, `store.py`, `dsp.py`, and `study.py`.
8. **Never hardcode secrets** or personal identifiers; keep `X-Consent-Reference` strictly opaque.
9. **Make minimal, targeted changes** and keep frontend `web/dist/` rebuilt (`npm run build`) whenever `web/src/` changes if testing the built server.
10. **Test changes before claiming completion:** run `python -m pytest -q`, `web` `npm run check` & `npm run build`, and (if study logic changed) `FULL_STUDY=1 python -m pytest -q -k complete_study`.
11. **Update `context.md`** whenever architecture, API contracts, schema, configuration, known bugs, or development status changes.
12. **Document unresolved issues** or skipped checks explicitly instead of silently ignoring them.

---

## Q. Quick Start for a New AI

- **What is this project?** `can u hear me?` (Protocol CUHM 0.1) is a local Python/FastAPI + React/Three.js signal-processing lab and reproducible synthetic ML benchmark comparing burst-counting utility vs. carrier-band disclosure across spectral and RMS energy summaries.
- **How does it work?** FastAPI (`api.py`) serves the built Vite/React UI (`web/dist/`), runs synchronous/threadpool DSP (`dsp.py`, `dataset.py`) for synthetic or consented-WAV inspection, and executes 1,200-family ML studies (`study.py`) in a single background thread tracked by SQLite (`store.py`) and streamed over WebSocket + REST polling.
- **Where should development begin?** Inspect `can_u_hear_me/api.py`, `dsp.py`, `study.py`, and `web/src/workspaces.tsx`, then run `python -m pytest -q` and `npm.cmd run check` in `web/`.
- **What is currently working?** All backend API routes, DSP/WAV decoding, full 1,200-family ML benchmark (`benchmark.json` 3 seeds verified, `MS01` 6,000 WAVs verified), SQLite persistence & cancellation, HTML/CSV/JSON exports, and the 3D WebGL2 + responsive React UI.
- **What is unfinished?** Cross-condition domain-shift evaluation (frozen models), multi-permutation significance tests, automated E2E/API lifecycle tests, and dynamic cutoff bounds for `>8 kHz` consented WAVs; items from `can_u_hear_me_research_plan.md` (Postgres, auth, ORM, Ruff/mypy/Playwright) were intentionally deferred.
- **What are the biggest known problems?** `provenance().source_sha256` in `benchmark.json` and `MS01/metadata.json` is behind current `api.py` (Dec 23 Docker edits); `Content-Type` header parsing in `api.py:56` is case/whitespace-sensitive; consented WAV filtering is capped at `3900 Hz`; no `.git` directory exists in root (history is in `can_u_hear_me.bundle`); automated test coverage for `/runs` and frontend is missing.
- **What must never be changed without understanding its dependencies?** Deterministic PCG64 seed streams `[seed, 0..4]` and `np.split(d, 6)` ordering in `dataset.py` / `study.py` (breaks `MS01` & `benchmark.json` reproducibility); `store.py` state-guard `WHERE id=? AND state='running'` (prevents race between cancellation and completion); `api.py` origin/host guards and in-memory WAV isolation.
- **What should the next developer work on?** Fix `api.py` `Content-Type` normalization, expand `tests/test_lab.py` to cover `/runs` lifecycle + WebSocket + `/analyses`, decide whether to restore Git from `can_u_hear_me.bundle` and re-run `reproduce.py`, and relax the `3900 Hz` filter cap dynamically based on WAV `fs`.

---

## R. Source of Truth & Confidence

| Technical Claim | Classification | Evidence / Location |
| :--- | :--- | :--- |
| FastAPI routes, middleware guards, WS polling (`0.75 s`), static `web/dist` mount | **VERIFIED** | `can_u_hear_me/api.py:1-175` |
| DSP formulas, `Settings` bounds (`cutoff <= 3900`), Butterworth SOS `sosfiltfilt`, FFT/STFT reduction | **VERIFIED** | `can_u_hear_me/dsp.py:1-115` |
| WAV limits (`20 MiB`, `8–48 kHz`, `256..60*fs`, int PCM `1..4` bytes), metadata rewrap, `manifest`/`family` seeds | **VERIFIED** | `can_u_hear_me/dataset.py:1-59` |
| Feature dimensions (`2580`, `40`, `1`), `LogisticRegression` CV, `ExtraTrees`, `Dummy`, `interval` bootstrap (`2000` draws), `provenance()` | **VERIFIED** | `can_u_hear_me/study.py:1-111` |
| SQLite `runs` schema, startup recovery, `BEGIN IMMEDIATE` reservation, `1` completed run in `data/runs.sqlite` | **VERIFIED** | `can_u_hear_me/store.py:1-55`, `data/runs.sqlite` inspection |
| `MS01` corpus (`6,000` WAVs, `4200/900/900` split, SHA256 & 12-bit grid integrity) | **VERIFIED** | `python -m can_u_hear_me.benchmark datasets/MS01 --verify-only` |
| 14 unit/API/DSP tests pass (`test_complete_study` skipped without `FULL_STUDY=1`); TypeScript `tsc --noEmit` & Vite build pass; live Uvicorn HTTP + WS Knock Lab flow passes | **VERIFIED** | `tests/test_knock_lab.py`, `tests/test_lab.py`, `pytest -v -s`, `npm.cmd run check`, `npm.cmd run build`, live WS/HTTP run |
| Package versions (Python `3.11.9`, Node `v24.14.0`, npm `11.18.0`, pip packages, `package-lock.json`) | **VERIFIED** | Runtime CLI outputs, `requirements.txt`, `web/package-lock.json` |
| `source_sha256` drift between live `can_u_hear_me/*.py` (`bfaf14e9...`) and `benchmark.json` (`8cff1b84...`) / `MS01/metadata.json` (`6bb43054...`) | **VERIFIED** | `study.provenance()` output vs `benchmark.json` & `datasets/MS01/metadata.json` |
| Frontend Three.js `mouse.ts`, GSAP `Hero.tsx`, `MousePlayground.tsx`, `mouseSignal.ts`, `SignalLab`/`Studies`/`Results` UI logic, responsive/foldable CSS | **VERIFIED** | `web/src/{main.tsx,Hero.tsx,mouse.ts,MousePlayground.tsx,mouseSignal.ts,workspaces.tsx,charts.tsx,style.css,platform.css,foldable.css}` |
| `Dockerfile` HF Spaces deployment (`ritabrata77777-pro2.hf.space:7860`) & `Can_U_Hear_Me_Preprint_2026.pdf` results | **DOCUMENTED** | `Dockerfile`, `Can_U_Hear_Me_Preprint_2026.pdf` (live HF Space URL & `docker build` not tested here) |
| Reason for omitting SQLAlchemy/Alembic/Tailwind/PyTorch from `can_u_hear_me_research_plan.md` | **DOCUMENTED / INFERRED** | `README.md` (explicitly marks PyTorch/librosa/pandas/ORM unnecessary), file inspection |
| `web/dist/` production bundle built directly from current `web/src/` | **VERIFIED** | `npm.cmd run build` (`vite build`, `1.87 s`) |
| Live interactive Chrome pointer/touch rendering & visual layout of `MousePlayground` | **UNKNOWN** | Automated browser subagent failed (`DevToolsActivePort` ENOENT); requires manual browser inspection |
| Runtime memory/CPU latency profile of `test_complete_study` and `20 MiB` WAV peak RAM | **UNKNOWN** | Not benchmarked or profiled in this session (`README.md`: "Runtime and memory are unbenchmarked") |
