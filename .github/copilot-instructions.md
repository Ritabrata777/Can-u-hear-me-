# Repository Contributor & Agent Guidelines

- Read `docs/architecture/ARCHITECTURE.md` and `RESEARCH.md` before modifying backend or frontend modules.
- Preserve strict separation between:
  1. Synthetic ML benchmark (`can_u_hear_me/study.py`, `dataset.py`, `store.py`, `datasets/MS01`).
  2. Ephemeral consented WAV inspection (`POST /api/v1/datasets/import`).
  3. Visitor Mouse Playground & Knock Detection Lab (`web/src/MousePlayground.tsx`, `web/src/KnockLab.tsx`, `can_u_hear_me/hardware.py`, `knock_dsp.py`, `knock_routes.py`).
- Never alter deterministic PCG64 seed streams (`[seed, 0..4]`) or `MS01` generation math without updating protocol versioning, `datasets/MS01`, and `benchmark.json`.
- Keep the stack dependency-light: standard `sqlite3`, NumPy, SciPy, scikit-learn, FastAPI, React 18, TypeScript, Three.js, GSAP, and vanilla CSS.
- Validate changes with `python -m pytest -q` and `npm run check && npm run build` inside `web/`.
