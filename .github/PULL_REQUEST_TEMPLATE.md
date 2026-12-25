## Summary
Describe what changed and why.

## Scope Check
- [ ] Preserves `Protocol CUHM 0.1` (`MS01`, `benchmark.json`, and `study.py` seed streams unchanged unless explicitly versioned)
- [ ] Preserves strict isolation between consented WAV / Mouse Playground / Knock Lab and ML training
- [ ] No secrets, SQLite files, logs, or build artifacts included

## Verification
- [ ] `python -m pytest -q`
- [ ] `npm run check` and `npm run build` in `web/`
- [ ] Documentation updated (`README.md`, `RESEARCH.md`, or `docs/architecture/ARCHITECTURE.md`)
