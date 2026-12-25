import { useCallback, useEffect, useRef, useState } from 'react'

const api = '/api/v1/knock'

type DeviceInfo = {
  id: string
  name: string
  interface_path: string
  vendor_id: string | null
  product_id: string | null
  buttons: number
  reported_sample_rate_hz: number
  compatibility: 'compatible' | 'limited' | 'unsupported'
  compatibility_reason: string
  is_external_candidate: boolean
}

type DevicesResponse = {
  platform_supported: boolean
  platform_note: string
  devices: DeviceInfo[]
}

type CalibrationProfile = {
  sample_rate_hz: number
  frame_count: number
  noise_floor_rms: number
  baseline_median: number
  baseline_mad: number
  threshold: number
  quality_ok: boolean
  quality_reason: string
}

type KnockEvent = {
  id: number
  timestamp_ms: number
  peak_amplitude: number
  duration_ms: number
  energy: number
  active_frames: number
  drift_ratio: number
  classification: 'possible_vibration' | 'detected_event'
  source_mode: 'real' | 'simulation'
}

type MotionFrame = {
  t_ms: number
  dx: number
  dy: number
  energy: number
}

type DetectionState =
  | 'unsupported_hardware'
  | 'waiting_for_baseline'
  | 'calibrating'
  | 'monitoring'
  | 'possible_vibration'
  | 'detected_event'
  | 'no_measurable_vibration'
  | 'insufficient_signal_quality'

type SessionPayload = {
  mode: 'real' | 'simulation' | null
  active: boolean
  device: DeviceInfo | null
  sampling: {
    packet_count: number
    min_dt_ms: number | null
    median_dt_ms: number | null
    estimated_hz: number | null
    dropped_absolute_packets: number
    connected: boolean
  }
  snapshot: {
    state: DetectionState
    status_detail: string
    calibration: CalibrationProfile | null
    events: KnockEvent[]
    suppressed_movements: number
    latest_frames: MotionFrame[]
    total_monitored_ms: number
  } | null
}

const STATE_LABELS: Record<DetectionState, string> = {
  unsupported_hardware: 'Unsupported hardware',
  waiting_for_baseline: 'Waiting for baseline',
  calibrating: 'Calibrating',
  monitoring: 'Monitoring',
  possible_vibration: 'Possible vibration event',
  detected_event: 'Detected experimental event',
  no_measurable_vibration: 'No measurable vibration',
  insufficient_signal_quality: 'Insufficient signal quality',
}

async function knockFetch<T>(path: string, body?: object): Promise<T> {
  const r = await fetch(
    api + path,
    body === undefined
      ? undefined
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  )
  const data = await r.json().catch(() => {
    throw Error('Local FastAPI backend unreachable on /api/v1/knock.')
  })
  if (!r.ok) {
    throw Error(
      typeof data.detail === 'string' ? data.detail : 'Knock lab request failed.',
    )
  }
  return data as T
}

export function KnockLab() {
  const [devicesInfo, setDevicesInfo] = useState<DevicesResponse | null>(null)
  const [selectedDeviceId, setSelectedDeviceId] = useState('')
  const [labMode, setLabMode] = useState<'real' | 'simulation'>('real')
  const [consent, setConsent] = useState(false)
  const [session, setSession] = useState<SessionPayload | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [durationS, setDurationS] = useState(2.0)
  const [sigma, setSigma] = useState(4.5)
  const [surfaceGain, setSurfaceGain] = useState(1.0)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const framesRef = useRef<MotionFrame[]>([])
  const calRef = useRef<CalibrationProfile | null>(null)
  const eventsRef = useRef<KnockEvent[]>([])

  const refreshDevices = useCallback(async () => {
    setError('')
    try {
      const res = await knockFetch<DevicesResponse>('/devices')
      setDevicesInfo(res)
      if (res.devices.length > 0) {
        const preferred =
          res.devices.find((d) => d.compatibility !== 'unsupported') ??
          res.devices[0]
        setSelectedDeviceId((cur) => cur || preferred.id)
      }
    } catch (err) {
      setError(String(err))
    }
  }, [])

  useEffect(() => {
    void refreshDevices()
  }, [refreshDevices])

  // Draw waveform directly onto canvas whenever frames/calibration update
  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    const h = canvas.height
    ctx.clearRect(0, 0, w, h)

    const frames = framesRef.current
    const cal = calRef.current
    const threshold = cal?.threshold ?? 0.9
    const maxEnergy = Math.max(
      threshold * 2.2,
      4.0,
      ...frames.map((f) => f.energy),
    )
    const yOf = (val: number) => h - 18 - (Math.min(val, maxEnergy) / maxEnergy) * (h - 32)

    // Baseline & zero axis
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, h - 18)
    ctx.lineTo(w, h - 18)
    ctx.stroke()

    if (cal) {
      // Baseline median reference
      ctx.save()
      ctx.setLineDash([4, 4])
      ctx.strokeStyle = 'rgba(174, 175, 177, 0.55)'
      const by = yOf(cal.baseline_median)
      ctx.beginPath()
      ctx.moveTo(0, by)
      ctx.lineTo(w, by)
      ctx.stroke()

      // Adaptive threshold reference
      ctx.strokeStyle = 'rgba(255, 101, 43, 0.85)'
      const ty = yOf(cal.threshold)
      ctx.beginPath()
      ctx.moveTo(0, ty)
      ctx.lineTo(w, ty)
      ctx.stroke()
      ctx.restore()
    }

    if (!frames.length) return

    // Sensor energy trace
    ctx.strokeStyle = '#f1efe9'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    for (let i = 0; i < frames.length; i++) {
      const x = (i / Math.max(1, frames.length - 1)) * w
      const y = yOf(frames[i].energy)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()

    // Event markers
    const tStart = frames[0].t_ms
    const tEnd = frames[frames.length - 1].t_ms
    const span = Math.max(1, tEnd - tStart)
    for (const ev of eventsRef.current) {
      if (ev.timestamp_ms >= tStart && ev.timestamp_ms <= tEnd) {
        const x = ((ev.timestamp_ms - tStart) / span) * w
        ctx.strokeStyle =
          ev.classification === 'detected_event' ? '#ff652b' : '#f5bd74'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(x, 10)
        ctx.lineTo(x, h - 18)
        ctx.stroke()
      }
    }
  }, [])

  // Stream live updates via WebSocket when connected, with clean fallback & teardown
  useEffect(() => {
    if (!session?.mode || !session.active) return
    let live = true
    const ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') +
        location.host +
        api +
        '/events',
    )
    ws.onmessage = (msg) => {
      if (!live) return
      const next = JSON.parse(msg.data) as SessionPayload
      framesRef.current = next.snapshot?.latest_frames ?? []
      calRef.current = next.snapshot?.calibration ?? null
      eventsRef.current = next.snapshot?.events ?? []
      drawWaveform()
      setSession(next)
    }
    const poll = setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        void knockFetch<SessionPayload>('/session/state')
          .then((next) => {
            if (!live) return
            framesRef.current = next.snapshot?.latest_frames ?? []
            calRef.current = next.snapshot?.calibration ?? null
            eventsRef.current = next.snapshot?.events ?? []
            drawWaveform()
            setSession(next)
          })
          .catch(() => {})
      }
    }, 500)
    return () => {
      live = false
      clearInterval(poll)
      ws.close()
    }
  }, [drawWaveform, session?.active, session?.mode])

  // Stop acquisition automatically when tab becomes hidden or page unloads
  useEffect(() => {
    const stopOnLeave = () => {
      void fetch(api + '/session/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        keepalive: true,
      }).catch(() => {})
    }
    const onVisibility = () => {
      if (document.hidden && session?.active) {
        stopOnLeave()
        setNotice('Acquisition stopped automatically when tab became hidden.')
        setSession((s) => (s ? { ...s, active: false } : s))
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', stopOnLeave)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', stopOnLeave)
    }
  }, [session?.active])

  const act = async (fn: () => Promise<SessionPayload>, msg = '') => {
    setBusy(true)
    setError('')
    setNotice(msg)
    try {
      const next = await fn()
      framesRef.current = next.snapshot?.latest_frames ?? []
      calRef.current = next.snapshot?.calibration ?? null
      eventsRef.current = next.snapshot?.events ?? []
      drawWaveform()
      setSession(next)
    } catch (err) {
      setError(String(err))
    } finally {
      setBusy(false)
    }
  }

  const triggerSim = async (
    kind: 'gentle_knock' | 'repeated_knocks' | 'mouse_movement' | 'noise_spike',
  ) => {
    setError('')
    try {
      await knockFetch('/simulate/trigger', { kind, surface_gain: surfaceGain })
    } catch (err) {
      setError(String(err))
    }
  }

  const selectedDevice =
    devicesInfo?.devices.find((d) => d.id === selectedDeviceId) ?? null
  const snap = session?.snapshot ?? null
  const stateKey: DetectionState = snap?.state ?? 'waiting_for_baseline'
  const confirmedEvents =
    snap?.events.filter((e) => e.classification === 'detected_event') ?? []
  const latestEvent =
    snap && snap.events.length > 0
      ? snap.events[snap.events.length - 1]
      : null
  const isSimulation = session?.mode === 'simulation'
  const canOperate =
    Boolean(session?.mode) && stateKey !== 'unsupported_hardware'

  return (
    <div className="layout playground">
      <div className="stack sidebar">
        <section>
          <h2>
            Knock Lab mode{' '}
            {isSimulation && <b className="sim-badge">SIMULATION</b>}
          </h2>
          <p>
            Investigates whether an optical mouse reports desk-knock
            vibrations via OS-level HID displacement deltas (<code>dx, dy</code>
            ). Uses <strong>no microphone</strong> and never records audio.
          </p>
          <div className="pair">
            <button
              type="button"
              aria-pressed={labMode === 'real'}
              onClick={() => setLabMode('real')}
            >
              Real hardware
            </button>
            <button
              type="button"
              aria-pressed={labMode === 'simulation'}
              onClick={() => setLabMode('simulation')}
            >
              Simulation
            </button>
          </div>
          {labMode === 'real' ? (
            <>
              <label>
                Connected pointing devices
                <select
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                >
                  {!devicesInfo?.devices.length && (
                    <option value="">No HID mouse devices found</option>
                  )}
                  {devicesInfo?.devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.compatibility})
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={() => void refreshDevices()}>
                Refresh devices
              </button>
              {devicesInfo && !devicesInfo.platform_supported && (
                <small>{devicesInfo.platform_note}</small>
              )}
              {selectedDevice && (
                <small>{selectedDevice.compatibility_reason}</small>
              )}
            </>
          ) : (
            <small>
              SIMULATION MODE: generates illustrative damped 200 Hz vibration
              pulses. Never counts as real hardware evidence.
            </small>
          )}
          <label>
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />{' '}
            I consent to local sensor displacement capture for this experiment.
          </label>
          <button
            type="button"
            className="primary"
            disabled={
              busy ||
              !consent ||
              (labMode === 'real' &&
                Boolean(devicesInfo?.platform_supported) &&
                !selectedDeviceId)
            }
            onClick={() =>
              void act(
                () =>
                  knockFetch('/session/connect', {
                    mode: labMode,
                    device_id: labMode === 'real' ? selectedDeviceId : null,
                    consent,
                  }),
                labMode === 'simulation'
                  ? 'Connected in Simulation Mode. Run baseline calibration next.'
                  : 'Device session initialized.',
              )
            }
          >
            {labMode === 'simulation' ? 'Connect simulation' : 'Connect device'}
          </button>
        </section>

        <section>
          <h2>Calibration &amp; experiment</h2>
          <label>
            Calibration duration ({durationS.toFixed(1)} s)
            <input
              type="range"
              min={1.0}
              max={5.0}
              step={0.5}
              value={durationS}
              onChange={(e) => setDurationS(Number(e.target.value))}
            />
          </label>
          <label>
            Threshold sensitivity ({sigma.toFixed(1)} sigma)
            <input
              type="range"
              min={2.5}
              max={8.0}
              step={0.5}
              value={sigma}
              onChange={(e) => setSigma(Number(e.target.value))}
            />
          </label>
          <div className="pair">
            <button
              type="button"
              disabled={busy || !canOperate}
              onClick={() =>
                void act(
                  () =>
                    knockFetch('/session/calibrate', {
                      duration_s: durationS,
                      sensitivity_sigma: sigma,
                    }),
                  'Calibrating quiet desk baseline...',
                )
              }
            >
              {snap?.calibration ? 'Recalibrate' : 'Calibrate baseline'}
            </button>
            <button
              type="button"
              disabled={
                busy || !canOperate || !snap?.calibration?.quality_ok || session?.active
              }
              onClick={() =>
                void act(
                  () => knockFetch('/session/start', {}),
                  'Monitoring started.',
                )
              }
            >
              Start experiment
            </button>
          </div>
          <div className="pair">
            <button
              type="button"
              disabled={busy || !session?.active}
              onClick={() =>
                void act(() => knockFetch('/session/stop', {}), 'Acquisition stopped.')
              }
            >
              Stop experiment
            </button>
            <button
              type="button"
              disabled={busy || !session?.mode}
              onClick={() =>
                void act(() => knockFetch('/session/reset', {}), 'Experiment reset.')
              }
            >
              Reset experiment
            </button>
          </div>
          {notice && <small>{notice}</small>}
          {error && <p role="alert">{error}</p>}
        </section>

        {isSimulation && (
          <section>
            <h2>
              Simulation triggers <b className="sim-badge">SIM</b>
            </h2>
            <label>
              Surface coupling gain ({surfaceGain.toFixed(2)}x)
              <input
                type="range"
                min={0.4}
                max={2.0}
                step={0.05}
                value={surfaceGain}
                onChange={(e) => setSurfaceGain(Number(e.target.value))}
              />
            </label>
            <button
              type="button"
              disabled={!snap?.calibration?.quality_ok}
              onClick={() => void triggerSim('gentle_knock')}
            >
              Inject gentle knock
            </button>
            <button
              type="button"
              disabled={!snap?.calibration?.quality_ok}
              onClick={() => void triggerSim('repeated_knocks')}
            >
              Inject repeated knocks (3x)
            </button>
            <button
              type="button"
              disabled={!snap?.calibration?.quality_ok}
              onClick={() => void triggerSim('mouse_movement')}
            >
              Inject ordinary mouse sweep
            </button>
            <button
              type="button"
              disabled={!snap?.calibration?.quality_ok}
              onClick={() => void triggerSim('noise_spike')}
            >
              Inject 1-count glitch
            </button>
          </section>
        )}
      </div>

      <div className="stack monitor">
        <section>
          <div className="playground-head">
            <h2>
              A. Device &amp; compatibility{' '}
              {isSimulation && <b className="sim-badge">SIMULATION MODE</b>}
            </h2>
            <small>
              State: <b>{STATE_LABELS[stateKey]}</b>
            </small>
          </div>
          <div className="ici-strip">
            <div className="stat">
              Connection:{' '}
              {session?.device
                ? session.sampling.connected
                  ? 'Connected'
                  : 'Disconnected / Stopped'
                : 'Not connected'}
              <br />
              Model: {session?.device?.name ?? selectedDevice?.name ?? 'None'}
            </div>
            <div className="stat">
              Compatibility:{' '}
              {session?.device?.compatibility ??
                selectedDevice?.compatibility ??
                'Unknown'}
              <br />
              Raw access:{' '}
              {isSimulation
                ? 'Synthetic 200 Hz generator'
                : devicesInfo?.platform_supported
                  ? 'Win32 HID (dx, dy) · no pixel frames'
                  : 'Unavailable on host OS'}
            </div>
            <div className="stat">
              Sampling:{' '}
              {session?.sampling.estimated_hz
                ? `${session.sampling.estimated_hz} Hz (${session.sampling.median_dt_ms} ms)`
                : session?.device?.reported_sample_rate_hz
                  ? `${session.device.reported_sample_rate_hz} Hz reported`
                  : 'Event-driven / idle'}
              <br />
              Packets: {session?.sampling.packet_count ?? 0} · Quality:{' '}
              {snap?.calibration
                ? snap.calibration.quality_ok
                  ? 'Stable'
                  : 'Insufficient'
                : 'Uncalibrated'}
            </div>
          </div>
          <small>{snap?.status_detail ?? devicesInfo?.platform_note ?? ''}</small>
        </section>

        <section>
          <div className="playground-head">
            <h2>
              B &amp; C. Baseline calibration &amp; live sensor waveform
            </h2>
            <small>200 Hz uniform bins · HID displacement counts</small>
          </div>
          <canvas
            ref={canvasRef}
            width={640}
            height={165}
            className="scope-canvas"
            aria-label="Live sensor displacement energy, baseline, and adaptive detection threshold"
          />
          <div className="ticks">
            <span>White: sensor energy</span>
            <span>Gray dashed: baseline</span>
            <span>Orange dashed: threshold</span>
          </div>
          <div className="pair">
            <div className="stat">
              Calibration:{' '}
              {snap?.calibration
                ? snap.calibration.quality_ok
                  ? 'Complete'
                  : 'Failed quality check'
                : stateKey === 'calibrating'
                  ? 'Collecting quiet frames…'
                  : 'Waiting for baseline'}
              <br />
              Noise floor RMS:{' '}
              {snap?.calibration
                ? snap.calibration.noise_floor_rms.toFixed(4)
                : '—'}
            </div>
            <div className="stat">
              Adaptive threshold:{' '}
              {snap?.calibration
                ? `${snap.calibration.threshold.toFixed(2)} counts`
                : '—'}
              <br />
              Monitored:{' '}
              {snap ? `${(snap.total_monitored_ms / 1000).toFixed(1)} s` : '0.0 s'}{' '}
              · Suppressed moves: {snap?.suppressed_movements ?? 0}
            </div>
          </div>
        </section>

        <section>
          <h2>D. Vibration event telemetry</h2>
          <div className="pair">
            <div className="stat">
              Confirmed events: {confirmedEvents.length} (total logged:{' '}
              {snap?.events.length ?? 0})
              <br />
              Status: {STATE_LABELS[stateKey]}
            </div>
            <div className="stat">
              Latest event:{' '}
              {latestEvent
                ? `${latestEvent.classification} · ${latestEvent.peak_amplitude.toFixed(2)} counts · ${latestEvent.duration_ms.toFixed(0)} ms`
                : 'None yet'}
              <br />
              Timestamp:{' '}
              {latestEvent ? `${(latestEvent.timestamp_ms / 1000).toFixed(2)} s` : '—'}
            </div>
          </div>
          {snap && snap.events.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Source</th>
                  <th>Status</th>
                  <th>Amplitude</th>
                  <th>Duration</th>
                  <th>Drift</th>
                </tr>
              </thead>
              <tbody>
                {snap.events
                  .slice(-6)
                  .reverse()
                  .map((ev) => (
                    <tr key={ev.id}>
                      <td>{ev.id}</td>
                      <td>{ev.source_mode}</td>
                      <td>{ev.classification}</td>
                      <td>{ev.peak_amplitude.toFixed(2)}</td>
                      <td>{ev.duration_ms.toFixed(0)} ms</td>
                      <td>{ev.drift_ratio.toFixed(2)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </section>

        <section>
          <h2>Guided visitor experiment &amp; physical limits</h2>
          <p>
            1. Connect an external optical mouse (or use Simulation Mode). 2.
            Place the mouse still on a solid desk. 3. Click{' '}
            <strong>Calibrate baseline</strong> and leave it untouched until
            calibration completes. 4. Gently tap the desk surface near the mouse
            (never strike equipment). 5. Observe whether a vibration transient
            crosses the adaptive threshold, and repeat to test consistency.
          </p>
          <small>
            Detection depends strongly on mouse model, optical sensor CPI,
            firmware rest-deadzone gating, desk surface material, positioning,
            actual HID polling frequency, and ambient vibration noise.
          </small>
        </section>
      </div>
    </div>
  )
}
