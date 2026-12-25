# Contributing to can u hear me?

Thank you for your interest in improving **can u hear me? (Protocol CUHM 0.1)**.

## Development Setup

1. Create a Python 3.11 virtual environment and install dependencies:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   ```
2. Install frontend dependencies and build or run the Vite dev server:
   ```powershell
   Set-Location web
   npm.cmd ci
   npm.cmd run check
   npm.cmd run build
   ```
3. Run the backend test suite and verify the bundled `MS01` corpus:
   ```powershell
   python -m pytest -q
   python -m can_u_hear_me.benchmark datasets/MS01 --verify-only
   ```

## Engineering & Scientific Integrity Rules

* **Preserve `Protocol CUHM 0.1` reproducibility:** Do not alter deterministic RNG streams (`[seed, 0..4]`), `MS01` generation math (`can_u_hear_me/dsp.py`, `can_u_hear_me/dataset.py`), or feature definitions (`can_u_hear_me/study.py`) without explicitly versioning the protocol and regenerating `benchmark.json` and `datasets/MS01`.
* **Keep user/browser inputs strictly separated:** Ephemeral consented WAV uploads (`POST /api/v1/datasets/import`), browser pointer events (`MousePlayground`), and real/simulated knock lab buffers (`can_u_hear_me/knock_routes.py`) must never enter `MS01`, SQLite `runs`, or synthetic ML training pipelines.
* **No covert capture:** Never introduce microphone access, audio recording, hidden background monitoring, or persistent storage of visitor interaction telemetry.
* **Maintain honest claims:** Do not present Simulation Mode waveforms or heuristic browser-event rules as physical hardware measurements or formal differential-privacy guarantees.
* **Minimize dependencies:** Avoid adding heavy frameworks, ORMs, or external runtime APIs unless clearly justified.

## Pull Request Checklist

- [ ] `python -m pytest -q` passes (`FULL_STUDY=1` run if `study.py` or `dataset.py` changed)
- [ ] `npm run check` and `npm run build` succeed in `web/`
- [ ] Documentation (`README.md`, `RESEARCH.md`, or `docs/architecture/ARCHITECTURE.md`) updated for any API, CLI, or architectural changes
- [ ] No local logs, SQLite databases, archives, or secrets included in the diff
