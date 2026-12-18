import { useEffect, useRef, useState, FormEvent } from 'react'

import { Trace, Heatmap } from './charts'

const api = '/api/v1'
async function request(path: string, init?: RequestInit) {
  const r = await fetch(api + path, init)
  const body = await r.json().catch(() => {
    throw Error('Start the local FastAPI server to continue.')
  })
  if (!r.ok)
    throw Error(
      typeof body.detail === 'string'
        ? body.detail
        : (body.detail?.[0]?.msg ?? 'Analysis request failed.'),
    )
  return body
}
const post = (body: object) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
const pct = (n: number) => (100 * n).toFixed(1) + '%'
const download = (name: string, value: unknown) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  )
  a.download = name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
type Quality = { rmse: number; snr: number | null; exact: boolean }
type Analysis = {
  fs: number
  seconds: number
  source: string
  peak: number | null
  grid: number[][]
  end: number
  wave: number[][]
  fft: number[][]
  metrics: null | { before: Quality; after: Quality; clip: number }
}
type Score = {
  accuracy: number
  f1: number
  loss: number
  matrix: number[][]
  curve: number[][]
  C: number
  tree: number
  dummy: number
  shuffled: number
}
type Result = {
  scores: Record<string, Record<string, Score>>
  comparisons: Record<string, number[]>
  clipped_fraction: number
}
type Run = {
  id: string
  created: string
  state: string
  progress: number
  config: Record<string, string | number>
  result?: Result
  error?: string
}
type Family = { id: number; split: string; count: number; band: number }

function Field({
  label,
  name,
  value,
  min,
  max,
  options,
}: {
  label: string
  name: string
  value: string | number
  min?: number
  max?: number
  options?: string[]
}) {
  return (
    <label>
      {label}
      {options ? (
        <select name={name} defaultValue={value}>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input
          name={name}
          type="number"
          defaultValue={value}
          min={min}
          max={max}
          required
        />
      )}
    </label>
  )
}
export function SignalLab() {
  const form = useRef<HTMLFormElement>(null)
  const [dirty, edit] = useState(false)
  useEffect(() => {
    const el = form.current!
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          observer.disconnect()
          if (
            !el.matches(':focus-within') &&
            el.querySelector('input[name=seed]')
          )
            el.requestSubmit()
        }
      },
      { rootMargin: '300px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const [upload, setUpload] = useState(false),
    [data, setData] = useState<Analysis>()
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [mode, setMode] = useState('lowpass')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const num = (key: string) => Number(f.get(key))
    const filter = {
      mode,
      cutoff: num('cutoff') || 1500,
      lower: num('lower') || 200,
      normalize: f.has('normalize'),
    }
    edit(false)
    setBusy(true)
    setError('')
    if (upload) setData(undefined)
    try {
      if (upload) {
        const file = f.get('file') as File
        if (file.size > 20 * 1024 ** 2) throw Error('20 MiB limit')
        const q = new URLSearchParams({
          mode,
          cutoff: String(filter.cutoff),
          lower: String(filter.lower),
          normalize: String(filter.normalize),
          expires: String(f.get('expires')),
          consent: 'research',
        })
        setData(
          await request('/datasets/import?' + q, {
            method: 'POST',
            body: file,
            headers: {
              'Content-Type': 'audio/wav',
              'X-Consent-Reference': String(f.get('reference')),
            },
          }),
        )
      } else
        setData(
          await request(
            '/analyses',
            post({
              ...filter,
              shape: f.get('shape'),
              frequency: num('frequency'),
              seed: num('seed'),
              snr: num('snr'),
              noise: f.get('noise'),
              bits: num('bits'),
            }),
          ),
        )
    } catch (err) {
      setError(String(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="layout">
      <form ref={form} onChange={() => edit(true)} onSubmit={submit}>
        <fieldset disabled={busy}>
          <h2>Signal source</h2>
          <select
            disabled={busy}
            value={upload ? 'wav' : 'synth'}
            aria-label="Signal source"
            onChange={(e) => {
              setUpload(e.target.value === 'wav')
              setData(undefined)
              setError('')
            }}
          >
            <option value="synth">Synthetic generator</option>
            <option value="wav">Consented WAV</option>
          </select>
          {upload ? (
            <>
              <p>
                PCM only, 8 to 48 kHz, up to 60 s and 20 MiB. Inspection only.
                Use an anonymous permission code. Clear the view when finished.
              </p>
              <input
                aria-label="WAV file"
                type="file"
                name="file"
                accept=".wav"
                required
              />
              <label>
                Permission code
                <input
                  autoComplete="off"
                  name="reference"
                  pattern="[a-zA-Z0-9_]{1,64}"
                  required
                />
              </label>
              <label>
                Permission valid through
                <input name="expires" type="date" required />
              </label>
              <label>
                <input type="checkbox" required /> I have explicit permission
                for research analysis.
              </label>
            </>
          ) : (
            <>
              <Field
                label="Waveform"
                name="shape"
                value="burst"
                options={['burst', 'tone', 'chirp', 'square']}
              />
              <Field
                label="Frequency or chirp end (Hz)"
                name="frequency"
                value={1050}
                min={20}
                max={3500}
              />
              <Field
                label="Noise"
                name="noise"
                value="white"
                options={['white', 'colored']}
              />
              <div className="pair">
                <Field
                  label="SNR · dB"
                  name="snr"
                  value={10}
                  min={-10}
                  max={60}
                />
                <Field label="Bits" name="bits" value={12} min={3} max={16} />
              </div>
              <Field
                label="Seed"
                name="seed"
                value={1729}
                min={0}
                max={2147483647}
              />
            </>
          )}
          <h2>Processing</h2>
          <select
            aria-label="Filter"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            {['lowpass', 'highpass', 'bandpass', 'off'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          {mode === 'bandpass' && (
            <Field
              label="Lower edge · Hz"
              name="lower"
              value={200}
              min={1}
              max={3800}
            />
          )}
          {mode !== 'off' && (
            <Field
              label="Cutoff or upper edge (Hz)"
              name="cutoff"
              value={1500}
              min={10}
              max={3900}
            />
          )}
          <label>
            <input type="checkbox" name="normalize" /> Normalize waveform
            display
          </label>
          <button disabled={busy} className="primary">
            {busy ? 'Processing…' : 'Analyze signal'}
          </button>
          {upload && (
            <button
              type="reset"
              disabled={busy}
              onClick={() => {
                setMode('lowpass')
                setData(undefined)
                setError('')
              }}
            >
              Clear file and plots
            </button>
          )}
          <p role="alert">{error}</p>
        </fieldset>
      </form>
      <div className="stack monitor" aria-busy={busy}>
        {!data ? (
          <section className="empty">
            <h2 aria-live="polite">
              {busy ? 'Processing signal…' : 'Signal monitor'}
            </h2>
            <p>
              Analyze a signal to inspect its waveform, spectrum and time
              varying power.
            </p>
          </section>
        ) : (
          <>
            <section>
              <small>
                {busy
                  ? 'Processing…'
                  : dirty
                    ? 'Settings changed · showing previous analysis'
                    : 'Last analysis'}{' '}
                · {data.source} · {data.fs} Hz · {data.seconds.toFixed(3)} s
              </small>
              <h2>
                Waveform <span>Input</span> <b>Output</b>
              </h2>
              <Trace rows={data.wave} unit="ms · 25 ms near input peak" />
              {data.metrics && (
                <>
                  <div className="pair">
                    {[data.metrics.before, data.metrics.after].map((m, i) => (
                      <div className="stat" key={i}>
                        {i ? 'Filtered' : 'Observed'} ·{' '}
                        {m.exact ? 'Exact' : m.snr?.toFixed(2) + ' dB SNR'}
                        <br />
                        RMSE {m.rmse.toFixed(6)}
                      </div>
                    ))}
                  </div>
                  <small>
                    Clipped samples {pct(data.metrics.clip)} · metrics against
                    clean signal
                  </small>
                </>
              )}
            </section>
            <section>
              <h2>
                FFT spectrum <b>Peak {data.peak?.toFixed(1) ?? '—'} Hz</b>
              </h2>
              <Trace
                rows={data.fft}
                unit="Hz · peak hold / dB relative to unit amplitude"
              />
            </section>
            <section>
              <h2>
                Output spectrogram <small>STFT · first 10 s max</small>
              </h2>
              <Heatmap {...data} />
            </section>
          </>
        )}
      </div>
    </div>
  )
}

function exportScores(run: Run, result: Result) {
  const rows = [
    'run_id,seed,noise,snr_db,bits,task,representation,balanced_accuracy,macro_f1,log_loss,selected_C,tree_accuracy,dummy_accuracy,shuffled_accuracy',
  ]
  const { seed, noise, snr, bits } = run.config
  for (const [task, views] of Object.entries(result.scores)) {
    for (const [view, score] of Object.entries(views)) {
      rows.push([
        run.id, seed, noise, snr, bits, task, view, score.accuracy,
        score.f1, score.loss, score.C, score.tree, score.dummy, score.shuffled,
      ].join(','))
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([rows.join('\r\n') + '\r\n'], {
    type: 'text/csv;charset=utf-8',
  }))
  a.download = 'scores-' + run.id + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function Results({ run }: { run: Run }) {
  const [task, setTask] = useState('count'),
    [view, setView] = useState('spectrum')
  const result = run.result!
  const s = result.scores[task][view]
  return (
    <>
      <section>
        <h2>Representation comparison</h2>
        <p>
          Logistic regression · Test balanced accuracy · 180 families ·
          synthetic only
        </p>
        <table>
          <thead>
            <tr>
              <th>View</th>
              <th>Count · utility</th>
              <th>Band · disclosure</th>
            </tr>
          </thead>
          <tbody>
            {Object.keys(result.scores.count).map((k) => (
              <tr key={k}>
                <td>{k}</td>
                {['count', 'band'].map((t) => (
                  <td key={t}>
                    {pct(result.scores[t][k].accuracy)}
                    <progress
                      aria-label={t + ' ' + k + ' balanced accuracy'}
                      max="1"
                      value={result.scores[t][k].accuracy}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Balanced chance is 1/3 for count and 1/2 for band. Lower band accuracy
          alone cannot prove privacy.
        </p>
        <h2>Paired differences</h2>
        <small>
          50 ms RMS minus spectrum · 2,000 paired bootstrap draws · percentage
          points
        </small>
        {Object.entries(result.comparisons).map(([t, [d, l, h]]) => (
          <div key={t}>
            <p>
              {t} · {(100 * d).toFixed(2)} pp · 95% CI [{(100 * l).toFixed(2)},{' '}
              {(100 * h).toFixed(2)}] pp
            </p>
            <div aria-hidden="true" className="interval">
              <span
                style={{ left: 50 + l * 50 + '%', width: (h - l) * 50 + '%' }}
              />
              <i style={{ left: 50 + d * 50 + '%' }} />
            </div>
          </div>
        ))}
        <div className="ticks">
          <span>−100 pp</span>
          <span>0</span>
          <span>+100 pp</span>
        </div>
        <small>
          Clipped fraction {pct(result.clipped_fraction)} · intervals
          conditional on fitted models
        </small>
      </section>
      <section>
        <h2>Model diagnostics</h2>
        <div className="pair">
          <select
            aria-label="Task"
            value={task}
            onChange={(e) => setTask(e.target.value)}
          >
            <option>count</option>
            <option>band</option>
          </select>
          <select
            aria-label="Representation"
            value={view}
            onChange={(e) => setView(e.target.value)}
          >
            {Object.keys(result.scores[task]).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        <p>
          Balanced accuracy {pct(s.accuracy)} · Macro F1 {s.f1.toFixed(3)} · Log
          loss {s.loss.toFixed(4)} · Selected C {s.C}
        </p>
        <p>
          Extra Trees {pct(s.tree)} · Dummy {pct(s.dummy)} · Shuffled{' '}
          {pct(s.shuffled)}
        </p>
        <h2>Confusion matrix</h2>
        <small>Rows actual · columns predicted</small>
        <table>
          <thead>
            <tr>
              <th>Class</th>
              {s.matrix.map((_, i) => (
                <th key={i}>{i + Number(task === 'count')}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {s.matrix.map((row, i) => (
              <tr key={i}>
                <th>{i + Number(task === 'count')}</th>
                {row.map((n, j) => (
                  <td
                    key={j}
                    style={{ background: 'rgba(248,94,29,' + n / 155 + ')' }}
                  >
                    {n}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <h2>Validation log loss</h2>
        <Trace loss rows={s.curve} unit="C · inverse regularization" />
        <div className="exports">
          <a href={api + '/runs/' + run.id + '/report'}>Download HTML report</a>
          <button onClick={() => exportScores(run, result)}>Export scores CSV</button>
          <button onClick={() => download('can_u_hear_me-' + run.id, run)}>
            Export JSON
          </button>
        </div>
      </section>
    </>
  )
}

export function Studies() {
  const [loading, load] = useState(false)
  const [sending, send] = useState(false)
  const [runs, setRuns] = useState<Run[]>([]),
    [run, setRun] = useState<Run>()
  const [families, setFamilies] = useState<Family[]>([]),
    [error, setError] = useState('')
  const refresh = () => {
    load(true)
    return request('/runs')
      .then((rows) => {
        setRuns(rows)
        setError('')
      })
      .catch((e) => setError(String(e)))
      .finally(() => load(false))
  }
  useEffect(() => {
    void refresh()
  }, [])
  useEffect(() => {
    if (!run || run.state !== 'running') return
    let active = true
    const path = '/runs/' + run.id
    const poll = () =>
      request(path)
        .then((r) => {
          if (active) {
            setRun(r)
            if (r.state !== 'running') void refresh()
          }
        })
        .catch((e) => setError(String(e)))
    const socket = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') +
        location.host +
        api +
        path +
        '/events',
    )
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data)
      if (m.state !== 'running') void poll()
      else if (active)
        setRun((r) =>
          r && r.id === run.id ? { ...r, progress: m.progress } : r,
        )
    }
    const timer = setInterval(poll, 3000)
    return () => {
      active = false
      clearInterval(timer)
      socket.close()
    }
  }, [run?.id, run?.state])
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    const f = new FormData(e.currentTarget)
    const c = {
      seed: Number(f.get('seed')),
      noise: f.get('noise'),
      bits: Number(f.get('bits')),
      snr: Number(f.get('snr')),
    }
    try {
      const dataset = await request('/datasets/synthetic', post(c))
      setFamilies(dataset.families)
      download('families-' + c.seed, dataset)
    } catch (err) {
      setError(String(err))
    }
  }
  async function launch(form: HTMLFormElement) {
    if (!form.reportValidity() || sending) return
    send(true)
    const f = new FormData(form)
    setError('')
    try {
      const { id } = await request(
        '/runs',
        post({
          seed: Number(f.get('seed')),
          noise: f.get('noise'),
          bits: Number(f.get('bits')),
          snr: Number(f.get('snr')),
        }),
      )
      setRun(await request('/runs/' + id))
      void refresh()
    } catch (err) {
      setError(String(err))
    } finally {
      send(false)
    }
  }
  return (
    <div className="layout">
      <div className="stack sidebar">
        <form onSubmit={submit}>
          <h2>New simulation</h2>
          <Field
            name="seed"
            label="Family seed"
            value={1729}
            min={0}
            max={2147483647}
          />
          <Field
            name="noise"
            label="Noise"
            value="white"
            options={['white', 'colored']}
          />
          <div className="pair">
            <Field
              name="snr"
              label="SNR · dB"
              value="10"
              options={['0', '10', '20']}
            />
            <Field name="bits" label="Bits" value={12} min={3} max={16} />
          </div>
          <button
            type="button"
            disabled={sending || run?.state === 'running'}
            className="primary"
            onClick={(e) => void launch(e.currentTarget.form!)}
          >
            {sending ? 'Starting…' : 'Train and evaluate'}
          </button>
          <button>Export split manifest</button>
          {families.length > 0 && (
            <small>{families.length} family records exported</small>
          )}
          <p role="alert">{error}</p>
        </form>
        <section>
          <h2>Run history</h2>
          <button disabled={loading} onClick={refresh}>
            {loading ? 'Loading…' : 'Refresh'}
          </button>
          {!loading && !runs.length && !error && <small>No saved runs</small>}
          {runs.map((r) => (
            <button
              aria-pressed={run?.id === r.id}
              key={r.id}
              onClick={() =>
                request('/runs/' + r.id)
                  .then(setRun)
                  .catch((e) => setError(String(e)))
              }
            >
              {r.created} UTC
              <br />
              {r.id.slice(0, 7)} · {r.state}
            </button>
          ))}
        </section>
      </div>
      <div className="stack">
        <section>
          <small>SYNTHETIC DATASET · 8 kHz</small>
          <h2>1,200 signal families</h2>
          <div className="split">
            <div>840 train</div>
            <div>180 validation</div>
            <div>180 test</div>
          </div>
          <p>
            Three burst counts x two tone bands x 200 families. Each clip lasts
            two seconds. All representations share the same split.
          </p>
          {!run && (
            <div className="pending">
              <small>Awaiting selection</small>
              <p>
                Start a simulation or select a run from history to inspect its
                results.
              </p>
            </div>
          )}
          {run && (
            <>
              <h2 aria-live="polite">
                {run.state === 'running'
                  ? 'Running ' + run.progress + '%'
                  : run.state}{' '}
                · {run.id.slice(0, 7)}
              </h2>
              <p>
                Seed {run.config.seed} · {run.config.noise} noise ·{' '}
                {run.config.snr} dB · {run.config.bits} bits
              </p>
              {run.state === 'running' && (
                <>
                  <progress
                    aria-label="Study progress"
                    value={run.progress}
                    max={100}
                  />
                  <button
                    onClick={() =>
                      request('/runs/' + run.id, { method: 'DELETE' })
                        .then(refresh)
                        .catch((e) => setError(String(e)))
                    }
                  >
                    Cancel study
                  </button>
                </>
              )}
              <p>{run.error}</p>
            </>
          )}
        </section>
        {run?.state === 'succeeded' && run.result && (
          <Results key={run.id} run={run} />
        )}
      </div>
    </div>
  )
}
