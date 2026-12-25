# can u hear me?

A local signal-processing workstation, interactive browser mouse playground, and reproducible synthetic benchmark (**Protocol CUHM 0.1**) comparing what a signal representation retains about an intended event target versus what it exposes about an unrelated frequency attribute.

[Live Demo](https://ritabrata77777-pro2.hf.space/) · [Research Protocol](RESEARCH.md) · [Preprint (PDF)](Can_U_Hear_Me_Preprint_2026.pdf) · [ResearchGate](https://www.researchgate.net/publication/419758576_Can_U_Hear_Me_Evaluating_Temporal_Energy_Summaries_for_Event_Utility_and_Carrier-Band_Disclosure_in_Synthetic_Sensor_Signals) · [Architecture](docs/architecture/ARCHITECTURE.md)

---

## What Survived a 50 ms Summary?

Motivated by optical-mouse vibration side-channel research ([*Mic-E-Mouse*](https://arxiv.org/abs/2509.13581v2)), **Protocol CUHM 0.1** isolates representation granularity using 1,200 independent two-second synthetic signals per seed (`8,000 Hz`, `10 dB` white Gaussian noise, `12-bit` quantization, `180` held-out test families per run):

* **Burst count (`1, 2, 3`, chance = `33.3%`):** Standardized logistic regression on `40 × 50 ms` RMS bins achieved **`100.00%`** balanced accuracy across all three reference seeds (`1729`, `1730`, `1731`), matching or exceeding pooled STFT power (`98.89%–99.44%`).
* **Carrier band (`300–500 Hz` vs `900–1100 Hz`, chance = `50.0%`):** Balanced accuracy dropped from **`100.00%`** (pooled STFT) to **`50.00%–55.00%`** with `50 ms` RMS (`Δ = −45.00 to −50.00` pp; 95% paired bootstrap CIs strictly below `−37.78` pp across `2,000` replicates).
* **Equal-energy & non-linear controls:** Global clip-wide RMS remained at chance (`31.11%–33.33%` count; `46.11%–52.22%` band), and 64-tree `ExtraTreesClassifier` scored `100.00%` on count and `48.33%–53.89%` on band.

These measurements apply strictly to the synthetic `MS01` signal population and do **not** establish formal privacy guarantees or physical hardware behavior. See [RESEARCH.md](RESEARCH.md) and [benchmark.json](benchmark.json) for full tables and five sensitivity contrasts (`0 dB`, `20 dB`, AR-1 colored noise, `6-bit`, `16-bit`).

![Mean waveform error across four simulated noise conditions](figures/noise_error.png)

---

## Key Capabilities

1. **Mouse Playground & Live Knock Detection Lab (`#playground`):**
   * **Live Knock Detection Lab (Hardware / Simulation):** On Windows, enumerates pointing devices via Win32 Raw Input (`WM_INPUT`), classifies compatibility honestly (flagging integrated touchpads as `Unsupported hardware`), calibrates a `200 Hz` quiet-desk noise floor, suppresses ordinary cursor sweeps, and separates real HID `(dx, dy)` displacement from a clearly labeled `Simulation Mode`.
   * **Browser Event Explorer (Modes A / B / C):** Client-side-only pointer telemetry, configurable inter-click pattern heuristics, and a side-by-side comparison of detailed synthetic spectra against `40 × 50 ms` RMS bins.
2. **Signal Laboratory (`#laboratory`):**
   * Synthesize `burst`, `tone`, `chirp`, or `square` waveforms with noise, quantization, 4th-order Butterworth SOS filtering, 25 ms waveforms, peak-hold FFT spectra, and STFT spectrograms.
   * Optionally inspect explicitly consented integer-PCM WAV files (`8–48 kHz`, `<= 60 s`, `<= 20 MiB`) purely in memory with metadata-stripping rewrap and zero disk/database persistence.
3. **Experiments & Privacy (`#experiments`):**
   * Run full `1,200`-family synthetic classification studies in a background thread tracked in SQLite (`data/runs.sqlite`), monitor progress via WebSocket + REST fallback, inspect confusion matrices and bootstrap CIs, and download standalone HTML, CSV, or JSON reports.
4. **Scroll-Driven 3D Introduction:** Procedural Three.js WebGL2 optical mouse render with GSAP `ScrollTrigger` and static `.webp` / reduced-motion fallbacks.

---

## Technology Stack

* **Backend:** Python `3.11`, FastAPI, Uvicorn, Pydantic v2, NumPy, SciPy, scikit-learn, Matplotlib, `threadpoolctl`, SQLite (`sqlite3` stdlib), Win32 Raw Input (`ctypes` on Windows).
* **Frontend:** React `18`, TypeScript `5.8`, Vite `6`, Three.js, GSAP, custom SVG/Canvas plots, vanilla CSS (dark/paper editorial theme with responsive and dual-screen foldable layouts).
* **Containerization:** Multi-stage `Dockerfile` (`node:22-alpine` → `python:3.11-slim`, port `7860`).

---

## Quick Start

### Prerequisites
* Python `3.11` with `venv`
* Node.js `>= 22.12` and `npm`

### Install & Build (Windows PowerShell)

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

Set-Location web
npm.cmd ci
npm.cmd run build
Set-Location ..
```

### Run the Built Application

```powershell
.\.venv\Scripts\python.exe -m uvicorn can_u_hear_me.api:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
```

Open **`http://127.0.0.1:8000`**. Interactive OpenAPI docs are available at `/docs` and `/openapi.json`. On Windows, you can also double-click `RunFrontend.cmd` (which invokes `RunFrontend.py`).

### Frontend Development Mode (Hot Reload)
Keep the Uvicorn backend running on `:8000`, then in a second terminal:

```powershell
Set-Location web
npm.cmd run dev
```

Open **`http://127.0.0.1:5173`** (Vite proxies `/api` HTTP and WebSocket traffic to `127.0.0.1:8000`).

### Docker

```powershell
docker build -t can-u-hear-me .
docker run --rm -p 7860:7860 can-u-hear-me
```

*(Note: Inside a Linux container, `KnockLab` Real Hardware Mode reports `Unsupported hardware` and provides `Simulation Mode` plus `Browser Event Explorer`.)*

---

## Verification & Reproducibility

### Run Automated Tests & Frontend Checks

```powershell
# Core unit, API, storage, and Knock Lab tests (14 active; 1 opt-in full study)
python -m pytest -q

# Opt-in full 1,200-family ML study test
$env:FULL_STUDY = "1"
python -m pytest -q -k complete_study
Remove-Item Env:FULL_STUDY

# Frontend TypeScript check & production build
Set-Location web
npm.cmd run check
npm.cmd run build
Set-Location ..
```

### Reproduce Benchmark, Figures & Dataset Verification

```powershell
# Verify all 6,000 WAVs, hashes, and 12-bit quantization grids in datasets/MS01
python -m can_u_hear_me.benchmark datasets/MS01 --verify-only

# Rebuild benchmark.json across seeds 1729, 1730, and 1731
python reproduce.py

# Regenerate training-only PNG figures in figures/
python figures/render.py

# Optional: export raw float64 arrays (~310 MB) under data/
python -m can_u_hear_me.export data\baseline --seed 1729 --snr 10 --noise white --bits 12
```

---

## Repository Structure

```text
├── can_u_hear_me/            # FastAPI backend, DSP, dataset, ML study, SQLite, hardware & knock DSP
├── web/                      # React + TypeScript + Three.js + Vite frontend
├── datasets/MS01/            # 6,000 paired synthetic PCM WAVs + manifest.csv + metadata.json
├── figures/                  # Descriptive training-split PNGs + render.py
├── tests/                    # pytest unit, API, storage, and knock-lab evaluation tests
├── docs/
│   ├── architecture/         # System architecture, DB schema, and API reference
│   └── archive/              # Historical Phase 1-2 feasibility proposal
├── .github/                  # CI workflow, PR/issue templates, contributor guidelines
├── benchmark.json            # 3-seed synthetic benchmark results
├── reproduce.py              # Rebuilds benchmark.json
├── Can_U_Hear_Me_Preprint_2026.pdf
├── RESEARCH.md               # Experimental protocol CUHM 0.1
├── Dockerfile                # Container build for Hugging Face Spaces / Docker
├── RunFrontend.cmd / .py     # Windows one-click launcher
├── CITATION.cff
├── CONTRIBUTING.md
└── LICENSE                   # MIT License
```

For full architectural, schema, and API details, see [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md). For dataset governance and anti-leakage rules, see [datasets/DATASET.md](datasets/DATASET.md).

---

## Limitations, Privacy & Scope

* **No microphone, speech recovery, or covert listening:** `Permissions-Policy: microphone=(), camera=()` is enforced on all HTTP responses. Consented WAV uploads are processed purely in memory and never persisted.
* **Mouse Playground & Knock Lab limits:** Browser Pointer Events cannot read raw optical sensor frames or physical desk knocks. Local Windows Raw Input reads HID relative `(dx, dy)` deltas only; external mouse sensitivity varies by CPI, polling rate, and firmware rest-deadzone gating.
* **Single trusted local user:** No user accounts, authentication, or multi-worker queue are included; keep local runs bound to `127.0.0.1` (`CAN_U_HEAR_ME_DATA` overrides SQLite storage directory).

---

## Contributing, License & Citation

* **Contributing:** See [CONTRIBUTING.md](CONTRIBUTING.md).
* **License:** Released under the [MIT License](LICENSE).
* **Citation:** See [CITATION.cff](CITATION.cff) or cite the [ResearchGate preprint](https://www.researchgate.net/publication/419758576_Can_U_Hear_Me_Evaluating_Temporal_Energy_Summaries_for_Event_Utility_and_Carrier-Band_Disclosure_in_Synthetic_Sensor_Signals).
