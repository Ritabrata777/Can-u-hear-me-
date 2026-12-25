> **Historical Design Proposal (Phase 1–2):** Written on December 17, 2026 prior to implementation. Several proposed dependencies (SQLAlchemy, Alembic, pandas, Jinja2, Tailwind CSS, Recharts, Ruff, mypy, Playwright) were intentionally simplified in the shipped application. See [ARCHITECTURE.md](../architecture/ARCHITECTURE.md) and [README.md](../../README.md) for the actual implementation.

# can u hear me? | Feasibility and architecture

17 December 2026 · Design baseline 0.1 · Phases 1 and 2

**Decision: proceed with a local simulation laboratory.** The first experiment asks whether a summary of a synthetic signal can preserve its event pattern while revealing less about an unrelated synthetic tone. A negative result is informative. No experiments have run yet.

## 1. What the reference establishes

The [AICPS repository](https://github.com/AICPS/Mic-E-Mouse) organizes research around separate signal and neural processing libraries, dataset utilities, native acquisition software, notebooks for AudioMNIST and VCTK, saved models and figures. Its notebooks separate waveform experiments from recognition and listener evaluation. This review covers the public tree and README. No repository software was executed or data imported.

[Fakih et al., Invisible Ears at Your Fingertips, v2](https://arxiv.org/html/2509.13581v2) investigate whether vibrations picked up by an optical mouse can expose speech. Their study distinguishes signal degradation, enhancement and evaluation. Sampling irregularity, quantization and uneven frequency response complicate measurement. They compare conventional DSP with learned spectral processing, evaluate signal fidelity and recognition separately, and include a listener study. Sections VII through IX discuss operating conditions and limitations including movement and surface dependence.

The transferable lesson is to vary one condition at a time and measure both waveform error and task performance. The original hardware, speech tasks and published scores are outside our benchmark. can u hear me? will use independent generators, test fixtures and reports. It will have no device readers, microphone permissions, pointer telemetry, speech decoding, identity models or imported reference weights.

## 2. Feasibility and boundaries

| Capability | What we can establish | Important limit |
|---|---|---|
| Waveform, FFT, STFT and filters | Frequency, timing, attenuation and distortion against known fixtures | Resolution depends on duration and window choice. A longer FFT alone cannot separate arbitrarily close tones. |
| Simulated sensor | Sensitivity to chosen noise, bandwidth and quantization assumptions | There is no measured transfer function, clock behavior or calibrated mechanical coupling. |
| Classification | Predictability of generated labels on independent families | A generator can create shortcuts. Hold out conditions and inspect controls. |
| Privacy comparison | Difference in measured predictability for specified features and models | A weak classifier can miss information. Chance performance cannot certify anonymity. |
| Consented WAV inspection | Descriptive plots and filter comparisons | Consent cannot be proven by a checkbox. No clean reference, identity inference or training on uploads. |

**Hardware budget.** A CPU laptop is the initial target. No mouse, microphone, external sensor or GPU is required. Plan for 8 GB RAM and 2 GB free disk as starting estimates, then profile. At 8,000 samples/s, 1,200 two-second mono float32 clips occupy 76.8 MB per signal version before overhead. Process in batches, regenerate derived views on demand and bound caches. Full spectrogram grids and repeated conditions can dominate storage.

**Local readiness.** The project directory was empty and outside Git. Python 3.11.9 and Node 24.14.0 responded to version checks. Package compatibility, available resources and runtime performance remain untested. SQLite will start with one writer. Multiple users, remote deployment, authentication and shared storage require a separate review.

## 3. First reproducible study

**Hypothesis.** A short sequence of energy measurements may retain burst timing while reducing predictability of a tone band. Both labels are artificial. The observer sees only the released representation, never seeds, filenames, labels or clean references as input.

1. Generate 1,200 independent two-second families at 8 kHz with seed 1729. Cross three envelope classes (one, two or three bursts) with two carrier bands (300 to 500 Hz or 900 to 1,100 Hz). Use 200 families per combination. Randomize phase, onset and amplitude independently of band. Match total clean energy across classes. Keep the clean waveform.
2. Within each combination assign 140 families to training, 30 to validation and 30 to final testing before generating variants. Keep every derivative of a family together. Record the exact assignment. Use separate random streams for content, splits and noise.
3. Add white noise at 10 dB as the primary condition. Compare 0 and 20 dB as secondary conditions. Separately vary low pass bandwidth and quantization with all other settings fixed. Record realized noise, quantizer bounds and clipping. Reserve colored noise for a distribution shift check.
4. Compare the same clips as a time resolved power spectrum, 50 ms RMS bins and a single RMS value. For the spectrum start with a 256 sample Hann window, 64 sample hop, 256 point FFT and no boundary padding. Record frequency units, power reference and log floor. Use the same time axis and color limits for comparisons.
5. Fit separate standardized logistic regressions for burst count (utility) and band (disclosure). Fit preprocessing on training data only. Select regularization on validation data using a predefined grid of 0.1, 1 and 10. Include a dummy predictor, shuffled training labels and a secondary nonlinear tree ensemble. Keep the test set sealed until choices are frozen.
6. Report balanced accuracy, macro F1, log loss, class counts and confusion matrices per task. Show validation loss against regularization. Only plot epoch curves for an iterative model with recorded history. Theoretical balanced chance is one third for count and one half for band. These are mathematical references.
7. Primary contrast is 50 ms RMS minus spectrum for each task at 10 dB. Bootstrap paired test families within each label combination 2,000 times with a recorded seed. Report 95% percentile intervals in percentage points. These intervals condition on the fitted models. Repeat with two additional generator seeds to assess variability separately.

**Decision rule.** Provisionally allow up to five percentage points of utility loss. Call the tradeoff promising only if the lower utility difference bound exceeds minus five points and the upper disclosure difference bound is below zero. Require evidence the full spectrum predicts band above chance. Flag disagreement between models, failed controls or wide intervals as inconclusive. This design threshold is a proposal, not a guarantee or a power calculation.

**Separate fidelity experiment.** Compare clean x with noisy and filtered estimates y on the same sample grid. Report RMSE = sqrt(mean((x − y)²)) and SNR = 10 log10(sum(x²) / sum((x − y)²)). Report the change in SNR against the noisy input. Preserve gain, document any delay correction and score identical intervals. Flag silence as undefined and zero error as exact. Never score aggregate summaries as reconstructed audio.

## 4. Independent system design

Use a modular Python application with a single local worker process. The browser submits configurations and renders results. The API validates requests, persists jobs and serves read-only results. The worker calls pure numerical modules and returns artifacts through a storage interface. Only the coordinator updates SQLite. Reports consume completed artifacts without retraining.

| Module | Interface and responsibility |
|---|---|
| Signal lab | Accept typed arrays, rate and settings. Return raw and processed samples, calibrated axes in seconds and Hz, spectrum and STFT. Reject invalid cutoffs, nonfinite values and too-short inputs. Normalize display copies only. |
| Dataset lab | Own generation recipes, source type, validation, digests, consent scope and group splits. Enforce source restrictions server side. |
| ML lab | Accept synthetic manifests only. Save features, fitted pipeline settings, predictions and metrics keyed by family. |
| Privacy lab | Compare paired representations, controls and uncertainty. Display predictability above chance alongside utility, with no universal risk score. |
| Dashboard | Linked waveform selection, spectrum and spectrogram, split counts, model comparisons, run history and persistent source labels. Use graphite panels, blue accents, distinct line styles, keyboard controls and stacked mobile views. |
| Reports | Produce self-contained HTML with embedded Matplotlib plots and a JSON manifest. Include objective, methodology, configuration, dataset, metrics, limitations and conclusions tied to the run ID. |

**API contract.** Proposed endpoints under /api/v1 include POST /datasets/synthetic, POST /datasets/import, POST /analyses, POST /runs, GET /runs/{id}, GET /runs/{id}/report and DELETE /datasets/{id}. A WebSocket at /runs/{id}/events carries status only. REST remains authoritative after reconnect. Publish OpenAPI at /openapi.json and interactive docs at /docs. Use structured validation errors, explicit size limits and queued, running, succeeded, failed or cancelled states. Mark interrupted runs on restart.

**Data lifecycle.** Bind to loopback, restrict origins and hosts, disable telemetry and avoid logging audio, paths or personal details. Accept only deliberate local PCM WAV uploads with a research permission reference, scope and expiry. Proposed limits are 20 MiB, 60 seconds, one or two channels and 8 to 48 kHz. Verify decoded length and headers. Reject unknown permission, malformed files and unsupported formats. Keep uploads temporary, purge on deletion or expiry and clean abandoned sessions on startup. Block upload-derived exports by default. Replaying an expired analysis requires authorized reimport.

**Persistence.** SQLite tables cover datasets, families, splits, runs, metrics and artifacts. Use opaque IDs and SHA256 digests for local array files. Store seed streams, generator version, configuration, split digest, code revision, dependency lock digest, platform, timestamps, warnings and artifact hashes per run. Publish results atomically after checks. For PostgreSQL migrate schema with Alembic and test identical queries before introducing additional workers.

## 5. Dependencies

| Stage | Proposed packages and tools |
|---|---|
| Environment | Git, Python 3.11, venv, pip and pip-tools, Node and npm. Commit exact lockfiles after a clean install and import check. |
| Numerical and reporting | NumPy, SciPy including WAV I/O, pandas, Matplotlib, Jinja2 with escaping enabled |
| Modeling | scikit-learn. Optional PyTorch for a later synthetic comparison and librosa for additional audio features only if justified. |
| Service | FastAPI, Uvicorn with standard extras, Pydantic, pydantic-settings, python-multipart, SQLAlchemy, Alembic. Later psycopg for PostgreSQL. |
| Client | React, React DOM, TypeScript, Vite, React plugin and type declarations, Tailwind CSS with Vite integration, Recharts and native Canvas for dense plots |
| Verification | pytest, pytest-cov, HTTPX, Ruff, mypy, Vitest, Testing Library, jsdom, Playwright and ESLint |

## 6. Delivery gates

Each implementation phase must include a short design note, complete files, tests, observed failures and fixes, rerun evidence and updated documentation before advancing.

| Phase | Deliverable | Exit check |
|---|---|---|
| 1 Research | Reference review and feasibility boundaries | Distinguish documented findings from planned demonstrations. |
| 2 Architecture | Contracts, experiment design and dependencies | Trace all six modules and both source types to allowed outputs. |
| 3 Setup | Git project, isolated environments, locks, typed configuration and logging | Clean install, imports, lint and smoke tests on Windows. |
| 4 DSP | Generator, noise, normalization, filters, FFT and STFT | Check a bin-centered tone, chirp direction, impulse response, measured noise power, silence and invalid inputs. |
| 5 Datasets | Manifests, import controls and deterministic splitting | Verify zero family overlap, repeatable hashes, invalid WAV rejection, expiry and deletion. |
| 6 ML and privacy | Baselines, paired evaluation and uncertainty | Verify known confusion counts, no test fitting, shuffled controls and synthetic-only enforcement. |
| 7 Backend | REST, OpenAPI, SQLite and job events | Test bad requests, disallowed origins, reconnects, cancellation, interrupted writes and restart. |
| 8 Dashboard | Responsive linked plots and experimental history | Compare rendered axes and values to fixtures. Check mobile, keyboard and empty states. |
| 9 Validation | End-to-end replay and resource measurements | Repeat from a clean environment, compare exact splits and numerical tolerances, document deviations. |
| 10 Publication | HTML report, figures, manifest and reproduction guide | Trace every figure to saved results, verify offline rendering and review limitations and redaction. |

**Current status.** Research and design review only. No dependencies installed, devices accessed, datasets downloaded, tests executed against application code or performance results generated. Next milestone is Phase 3.
