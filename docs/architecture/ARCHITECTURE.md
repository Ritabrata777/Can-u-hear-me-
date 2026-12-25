# System Architecture

This document describes the implemented software architecture of **can u hear me? (CUHM · Protocol CUHM 0.1)** as verified against the source code in `can_u_hear_me/` and `web/src/`.

---

## 1. Architectural Overview

`can u hear me?` is a **single-process, single-worker FastAPI application** serving a statically compiled React + TypeScript + Three.js frontend (`web/dist/`) and exposing REST + WebSocket endpoints under `/api/v1`.

Four functional boundaries are kept strictly isolated:

1. **Interactive Hero & Browser Event Explorer (`web/src/Hero.tsx`, `mouse.ts`, `MousePlayground.tsx`, `mouseSignal.ts`):** Purely client-side Three.js WebGL2 intro and browser Pointer-Event signal demonstration (Modes A, B, C) with zero network transmission and zero browser persistence.
2. **Mouse Knock Detection Lab (`can_u_hear_me/hardware.py`, `knock_dsp.py`, `knock_routes.py`, `web/src/KnockLab.tsx`):** Modular OS-level HID mouse acquisition (`Win32RawMouseBackend` on Windows; `UnsupportedPlatformBackend` elsewhere), `200 Hz` baseline calibration and impulse/movement discrimination, and a visibly labeled `Simulation Mode` (`409` if triggered during Real Hardware Mode).
3. **Ephemeral Signal Laboratory (`can_u_hear_me/dsp.py`, `dataset.py`):** In-memory synthetic waveform inspection and consented integer-PCM WAV decoding (`<= 20 MiB`, `8–48 kHz`, `<= 60 s`) with metadata-stripping rewrap and zero database writes.
4. **Reproducible ML Study Pipeline (`can_u_hear_me/study.py`, `store.py`, `report.py`):** Background-threaded `1,200`-family synthetic experiments coordinated by SQLite (`runs.sqlite`), streamed via WebSocket + REST polling, and exported to standalone HTML, CSV, and JSON.

```mermaid
flowchart LR
    Browser["Browser SPA<br/>(React 18 + Three.js + GSAP)"]
    API["FastAPI + Uvicorn (1 worker)<br/>can_u_hear_me/api.py"]
    DSP["Ephemeral DSP & WAV Engine<br/>dsp.py + dataset.py"]
    StudyWorker["Background Thread<br/>study.py (threadpool_limits=1)"]
    DB[("SQLite Ledger<br/>data/runs.sqlite")]
    Knock["Knock Lab Coordinator<br/>knock_routes.py + knock_dsp.py"]
    HW["Win32 Raw Input / Fallback<br/>hardware.py (WM_INPUT)"]

    Browser <-->|"HTTP / WS (/api/v1)"| API
    API -->|"POST /analyses, /datasets/import"| DSP
    API -->|"POST /runs, GET, DELETE"| DB
    API -->|"Spawn single study"| StudyWorker
    StudyWorker -->|"Checkpoints & cancellation"| DB
    API -->|"/api/v1/knock/*"| Knock
    Knock <-->|"Real Hardware Mode only"| HW
```

---

## 2. Backend Modules (`can_u_hear_me/`)

| Module | Responsibility |
| :--- | :--- |
| `api.py` | FastAPI lifespan, `TrustedHostMiddleware`, HTTP guard (`Origin`, `Content-Type`, `Permissions-Policy: microphone=(), camera=()`, `Cache-Control: no-store`), `/api/v1/*` routes, static `web/dist` mount. |
| `dsp.py` | `Settings` Pydantic schema, synthetic waveform generator (`burst`, `tone`, `chirp`, `square`), white/AR-1 colored noise & signed quantizer (`observe`), 4th-order Butterworth SOS `sosfiltfilt`, quality metrics, peak-hold FFT, STFT grid reduction. |
| `dataset.py` | Bounded in-memory integer-PCM WAV validation & rewrap (`decode`), deterministic `manifest(seed)` (1,200 families across 6 strata), and clean waveform generator (`family`, RMS `0.12`). |
| `study.py` | `Study` schema, feature extraction (`spectrum` 2,580-D, `bins` 40-D, `global` 1-D), `StandardScaler` + `LogisticRegression` CV (`C ∈ {0.1, 1.0, 10.0}`), `ExtraTreesClassifier`, `DummyClassifier`, shuffled control, `2,000`-draw stratified paired bootstrap (`interval`), and `provenance()`. |
| `store.py` | SQLite connection (`${CAN_U_HEAR_ME_DATA:-data}/runs.sqlite`), `runs` table initialization, startup crash recovery (`running` → `failed`), `BEGIN IMMEDIATE` single-run lock (`reserve`), state-guarded updates. |
| `report.py` | Self-contained HTML export with embedded Matplotlib PNG bar charts and escaped JSON manifest/predictions. |
| `hardware.py` | `MouseAcquisitionBackend` protocol, HID touchpad/mouse classifier (`classify_hid_mouse`), `Win32RawMouseBackend` (`ctypes` `WM_INPUT` + `RIDEV_DEVNOTIFY`), `UnsupportedPlatformBackend`. |
| `knock_dsp.py` | `200 Hz` (`5 ms`) uniform frame binner, MAD-based baseline calibration, 8-state vibration detector with directional-drift movement rejection, and `Simulation Mode` pulse generator. |
| `knock_routes.py` | Thread-safe `KnockLabManager` and `/api/v1/knock/*` REST + WebSocket coordinator. |
| `benchmark.py` | CLI builder and SHA-256 / quantization verifier for the `6,000`-WAV `MS01` corpus. |
| `export.py` | CLI exporter writing float64 `clean.npy`, `observed.npy` (`(1200, 16000)`), and `manifest.json`. |

---

## 3. SQLite Persistence Schema (`can_u_hear_me/store.py`)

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

* `state` values: `'running'`, `'succeeded'`, `'failed'`, `'cancelled'`.
* Only one row may be `'running'` at a time (`reserve()` acquires `BEGIN IMMEDIATE`).
* Cancellation (`DELETE /api/v1/runs/{uid}`) sets `state='cancelled'` and `progress=0`; the worker thread detects cancellation at its next progress checkpoint (`InterruptedError`), and `update()` guards mutations with `WHERE id=? AND state='running'`.
* Consented WAV uploads, Mouse Playground events, and Knock Lab buffers are **never** written to `runs.sqlite`.

---

## 4. API Reference (`/api/v1`)

| Route | Method | Purpose |
| :--- | :--- | :--- |
| `/analyses` | `POST` | Run synthetic Signal Lab analysis (`dsp.Settings` JSON). |
| `/datasets/synthetic` | `POST` | Return `1,200`-family manifest & split assignments (`study.Study` JSON). |
| `/datasets/import` | `POST` | Ephemeral `audio/wav` inspection (`X-Consent-Reference`, `consent=research`, `expires=YYYY-MM-DD`). |
| `/runs` | `POST` | Reserve and start a background `1,200`-family study (`202` or `409`). |
| `/runs` | `GET` | List latest 100 runs in reverse insertion order (summaries only). |
| `/runs/{uid}` | `GET` | Full configuration, state, progress, error, and result JSON. |
| `/runs/{uid}` | `DELETE` | Request cooperative cancellation of an active run. |
| `/runs/{uid}/report` | `GET` | Download standalone HTML report for a succeeded run. |
| `/runs/{uid}/events` | `WS` | Stream `{"state", "progress"}` every `0.75 s` (Origin-checked). |
| `/knock/devices` | `GET` | Enumerate OS pointing devices and compatibility status. |
| `/knock/session/connect` | `POST` | Connect a real HID mouse or start `simulation` mode (`consent: true` required). |
| `/knock/session/calibrate` | `POST` | Run quiet-desk baseline calibration (`duration_s`, `sensitivity_sigma`). |
| `/knock/session/start` / `stop` / `reset` | `POST` | Start, stop, or reset acquisition and clear buffers. |
| `/knock/session/state` | `GET` | Advance and return the current Knock Lab snapshot. |
| `/knock/simulate/trigger` | `POST` | Inject synthetic pulses in Simulation Mode (`409` in Real Hardware Mode). |
| `/knock/events` | `WS` | Stream live `200 Hz` Knock Lab frames and detection state (`10 Hz`, Origin-checked). |

---

## 5. Configuration Environment Variables

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `CAN_U_HEAR_ME_DATA` | `data` | Directory holding `runs.sqlite`. |
| `CAN_U_HEAR_ME_ALLOWED_ORIGINS` | `""` | Comma-separated extra allowed `Origin` URLs for HTTP & WebSockets. |
| `CAN_U_HEAR_ME_ALLOWED_HOSTS` | `localhost,127.0.0.1,testserver` | Comma-separated `TrustedHostMiddleware` hostnames (`*` for proxied deployments). |
| `SPACE_HOST` | `""` | Optional Hugging Face Space hostname added to allowed origins/hosts. |
| `FULL_STUDY` | Unset | Set `"1"` to enable `test_complete_study` in `pytest`. |
