# can u hear me?

A local workstation for signal processing, synthetic classification and privacy experiments. Compare what a representation retains about a useful event and what it exposes about an unrelated generated attribute.

**Local research prototype.** Explore the optical mouse in a scroll-driven 3D introduction, inspect signals in the lab or run the synthetic classification study. The mouse is an illustration. Reduced motion and browsers without WebGL use a static image.

## What survived a 50 ms summary?

Across three generator seeds, logistic regression counted bursts with 100% balanced accuracy using 40 RMS values per clip. Frequency-band accuracy fell from 100% with pooled spectra to 50.0% through 55.0% with RMS. Each run used 180 held-out synthetic families. These measurements cannot establish privacy for real recordings.

[Results and uncertainty](RESEARCH.md#reference-results) · [Machine-readable scores](benchmark.json) · [Original proposal](can_u_hear_me_research_plan.md) · [Preprint (ResearchGate)](https://www.researchgate.net/publication/419758576_Can_U_Hear_Me_Evaluating_Temporal_Energy_Summaries_for_Event_Utility_and_Carrier-Band_Disclosure_in_Synthetic_Sensor_Signals)

## Research figures

See the [illustrated benchmark](RESEARCH.md#benchmark-figures) for training-set error, spectrograms and frequency plots. The [Mic-E-Mouse project page](https://sites.google.com/view/mic-e-mouse) provides the external reference figures. Run `python figures/render.py` from the project directory with the released dataset to rebuild the local PNGs.

![Mean waveform error across four simulated noise conditions](figures/noise_error.png)

## Quick start on Windows

Prerequisites are Python 3.11 with venv, Node.js 22.12 or newer and npm. Run these PowerShell commands from the directory containing this README when ready. Initial installation requires network access.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Set-Location web
npm.cmd ci
npm.cmd run build
Set-Location ..
.\.venv\Scripts\python.exe -m uvicorn can_u_hear_me.api:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
```

Open [can u hear me?](http://127.0.0.1:8000). [REST documentation](http://127.0.0.1:8000/docs) and [OpenAPI JSON](http://127.0.0.1:8000/openapi.json) use the same port. The interactive API documentation may request external Swagger assets. The bundled dashboard uses local assets. Stop the server with Ctrl+C. Allow an active study to finish or cancel it first.

After setup, double-click `RunFrontend.cmd` on Windows to start the built app and open it in your browser. Keep the terminal open while working.

For frontend development, leave the backend running and use a second terminal in `web` with `npm.cmd run dev`. Open [the development UI](http://127.0.0.1:5173). Vite proxies REST and WebSocket traffic. The backend checks for `web/dist` at startup. Restart after the first frontend build if the root URL returns 404.

## First session

1. Open **Signal laboratory**. Choose a burst or tone, configure noise, bit depth and filter, then select **Analyze signal**. Change one parameter and analyze again. The trace compares the observed input and filtered output. Synthetic SNR and RMSE use the clean reference.
2. For approved files, select **Consented WAV**. Enter an opaque code containing letters, digits or underscores, permission expiry and affirmation. Use integer PCM, mono or stereo, 8 to 48 kHz, at least 256 samples, at most 60 seconds and 20 MiB. Stereo channels are averaged. Review the plots and clear the file and plots when finished.
3. Open **Experiments & privacy**. The study uses its own fixed burst generator and independent controls. Export the split manifest to inspect assignments. Select **Train and evaluate** to generate the dataset and fit the models. Signal lab settings and imported files cannot enter this job.
4. Review paired differences, diagnostic models and confusion matrices. Select a task and representation to change the validation plot. Use **Export scores CSV** for one row per task and representation, **Download HTML report** for plots or **Export JSON** for the full run. CSV accuracies are fractions from 0 to 1. Reopen a run from history after switching tabs or refreshing.
5. If a run appears busy, refresh history and open the active entry. Cancellation takes effect at the next progress checkpoint. Closing the browser leaves a submitted experiment active.

## Included datasets

See [datasets/DATASET.md](datasets/DATASET.md) for the bundled MS01 corpus. It contains 6,000 synthetic PCM WAVs from 1,200 families, including clean references and four paired noise conditions. Start with the white_10 view. Keep each family's derivatives together. The dashboard regenerates the observations from the same recipe rather than reading WAV files during training.

## Offline dataset files

The optional exporter creates a fresh directory and refuses to overwrite an existing one. Reserve at least 310 MB for one pair of float64 arrays. Keep the outputs under `data` to exclude them from source control.

```powershell
.\.venv\Scripts\python.exe -m can_u_hear_me.export data\baseline --seed 1729 --snr 10 --noise white --bits 12
```

The two arrays, `clean.npy` and `observed.npy`, each have shape (1200, 16000). Row indices in `manifest.json` map both arrays to families. The completion marker is a successfully written manifest. Discard incomplete exports before analysis. The dashboard generates its own arrays from the same recipe.

## Structure

| Path | Responsibility |
| --- | --- |
| can_u_hear_me/dsp.py | Generator, observation model, filters, FFT, STFT, error and display summaries |
| can_u_hear_me/dataset.py | In-memory WAV validation, family definitions and split assignment |
| can_u_hear_me/export.py | Offline synthetic array and metadata export |
| can_u_hear_me/study.py | Features, fitting, prediction, controls, bootstrap and provenance |
| can_u_hear_me/store.py | SQLite persistence and state transitions |
| can_u_hear_me/api.py | Loopback API, background job scheduling, status events and UI hosting |
| can_u_hear_me/report.py | Self-contained HTML including embedded PNG and run data |
| web/src | React, TypeScript, Three.js, GSAP, SVG and Canvas interface |
| tests/test_lab.py | Numerical fixtures, API and storage checks, opt-in full study |

The backend uses SciPy for audio and NumPy for tables of fixed-size features. Scikit-learn provides interpretable baselines and a tree comparison. PyTorch, librosa, pandas and a database ORM are unnecessary for these tasks and are deferred. PostgreSQL would require a new storage adapter, migrations and concurrency testing.

## Local API

All routes below share `/api/v1`. JSON requests must use the application/json content type. Use the generated schema for parameter bounds.

| Method and route | Contract |
| --- | --- |
| POST /analyses | JSON Settings, including an empty object for defaults. Returns plots and synthetic quality. |
| POST /datasets/synthetic | JSON Study. Returns family labels and split IDs without training. |
| POST /datasets/import | Raw audio/wav body, X-Consent-Reference header, consent=research and expires=YYYY-MM-DD query fields. Optional mode, lower, cutoff and normalize. Returns transient plots. |
| POST /runs | JSON Study. Returns 202 and ID or 409 if occupied. |
| GET /runs | Latest 100 run summaries in reverse insertion order |
| GET /runs/{id} | Configuration, state, progress, error and result when available |
| DELETE /runs/{id} | Request cancellation of an active study. Retains the ledger entry. |
| WS /runs/{id}/events | Status and progress. Browser also polls REST for recovery. |
| GET /runs/{id}/report | HTML download for a successful simulation |

Example study body

```json
{"seed":1729,"snr":10,"noise":"white","bits":12}
```

## Storage and privacy

The default database is `data/runs.sqlite` relative to the launch directory. Set `$env:CAN_U_HEAR_ME_DATA` before startup to choose a private directory. SQLite contains synthetic configurations, timestamps in UTC, labels, predictions, source digest, environment and results. Downloaded reports and exports remain wherever you save them. Stop the server before backing up the database.

Use one trusted local user and one Uvicorn worker. Startup marks interrupted runs failed. A worker thread processes one active study, with cancellation checked between operations. No account system, encryption layer, remote access controls or production queue is provided. Keep the service on loopback. Other local programs may access it.

Uploads are processed in memory with no intentional database or file persistence. Consent is self-attested. Keep permission records separately. The browser receives plots and samples which may be sensitive. Permission expiry is checked at submission, so clear the view manually before permission ends. Browser state, OS swap, screenshots and external logs are outside the deletion guarantee. No microphone, mouse monitoring, identity inference or real speech recovery is implemented.

## Verification

```powershell
.\.venv\Scripts\python.exe -m pytest -q
$env:FULL_STUDY = "1"
.\.venv\Scripts\python.exe -m pytest -q -k complete_study
Remove-Item Env:FULL_STUDY
Set-Location web
npm.cmd run check
npm.cmd run build
Set-Location ..
```

Also check an invalid WAV, zero input, mobile layout, cancellation, reload, offline report rendering and agreement between JSON and displayed values. Record actual failures and warnings. No browser automation suite is bundled.

For a reproducible release, save the resolved Python environment with `python -m pip freeze` from the activated environment, retain the generated npm lockfile and use npm ci for subsequent installs. Archive the source, run JSON, exact environment, test evidence and warnings together.

## Troubleshooting

* **No graphs**. Submit an analysis. Check server connectivity and filter bounds. The synthetic example loads when the lab enters view.
* **422**. Check sample format, consent fields, band edges or JSON schema. Floating point WAV and compressed files are unsupported.
* **High CPU**. The spectrum model uses 2,580 features. Run one study at a time. Runtime and memory are unbenchmarked.
* **No progress events**. Use the documented host and port. Reopen history for authoritative state.
* **Unexpected scores**. Read the limitations and control requirements in RESEARCH.md before interpreting results.
