import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { KnockLab } from './KnockLab'
import {
  buildRepresentations,
  classifyClicks,
  DEFAULT_THRESHOLDS,
  demoClicks,
  type ClickEvent,
  type InputKind,
  type PatternThresholds,
} from './mouseSignal'

type WorkspaceTab = 'knock' | 'browser'
type Mode = 'activity' | 'taps' | 'privacy'
type SessionState = 'idle' | 'active' | 'stopped' | 'error'

type TrailPoint = { x: number; y: number; t: number }
type SpeedSample = { t: number; v: number }

type HudSnapshot = {
  totalEvents: number
  moveCount: number
  clickCount: number
  speedPx: number
  peakSpeedPx: number
  buttonDown: boolean
  idleMs: number
  inputKind: InputKind
  statusLabel: string
}

const EMPTY_HUD: HudSnapshot = {
  totalEvents: 0,
  moveCount: 0,
  clickCount: 0,
  speedPx: 0,
  peakSpeedPx: 0,
  buttonDown: false,
  idleMs: 0,
  inputKind: 'mouse',
  statusLabel: 'Idle · capture off',
}

const TARGET_PATTERNS = [
  'Free exploration',
  'Single click',
  'Double click',
  'Rapid repeated clicks',
  'Rhythmic click pattern',
  'Irregular click pattern',
] as const

export function MousePlayground() {
  const [workspace, setWorkspace] = useState<WorkspaceTab>('knock')
  const [mode, setMode] = useState<Mode>('activity')
  const [session, setSession] = useState<SessionState>('idle')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [hud, setHud] = useState<HudSnapshot>(EMPTY_HUD)
  const [clicks, setClicks] = useState<ClickEvent[]>([])
  const [useDemo, setUseDemo] = useState(false)
  const [targetChallenge, setTargetChallenge] =
    useState<(typeof TARGET_PATTERNS)[number]>('Free exploration')
  const [thresholds, setThresholds] =
    useState<PatternThresholds>(DEFAULT_THRESHOLDS)
  const [reducedMotion, setReducedMotion] = useState(false)

  // High-frequency pointer data lives strictly in refs so pointermove never triggers React re-renders.
  const padCanvasRef = useRef<HTMLCanvasElement>(null)
  const waveCanvasRef = useRef<HTMLCanvasElement>(null)
  const synthWaveCanvasRef = useRef<HTMLCanvasElement>(null)
  const sessionStartRef = useRef<number>(0)
  const stoppedAtRef = useRef<number | null>(null)
  const lastMoveRef = useRef<{ x: number; y: number; t: number } | null>(null)
  const lastActivityRef = useRef<number>(0)
  const cursorRef = useRef<{ x: number; y: number }>({ x: 180, y: 110 })
  const trailRef = useRef<TrailPoint[]>([])
  const speedRingRef = useRef<SpeedSample[]>([])
  const clicksRef = useRef<ClickEvent[]>([])
  const countersRef = useRef({
    totalEvents: 0,
    moveCount: 0,
    clickCount: 0,
    speedPx: 0,
    peakSpeedPx: 0,
    buttonDown: false,
    inputKind: 'mouse' as InputKind,
  })
  const dirtyHudRef = useRef(false)
  const lastHudSyncRef = useRef(0)

  const clearBuffers = useCallback(() => {
    stoppedAtRef.current = null
    lastMoveRef.current = null
    lastActivityRef.current = 0
    cursorRef.current = { x: 180, y: 110 }
    trailRef.current = []
    speedRingRef.current = []
    clicksRef.current = []
    countersRef.current = {
      totalEvents: 0,
      moveCount: 0,
      clickCount: 0,
      speedPx: 0,
      peakSpeedPx: 0,
      buttonDown: false,
      inputKind: 'mouse',
    }
    dirtyHudRef.current = false
    setClicks([])
    setHud(EMPTY_HUD)
    setUseDemo(false)
  }, [])

  const drawPadAndScope = useCallback(
    (now: number, isActive: boolean, reduceMotion: boolean) => {
      const pad = padCanvasRef.current
      if (pad) {
        const ctx = pad.getContext('2d')
        if (!ctx) {
          setError('Canvas 2D context unavailable in this browser.')
          setSession('error')
          return
        }
        const w = pad.width
        const h = pad.height
        ctx.clearRect(0, 0, w, h)

        // Subtle technical coordinate grid
        ctx.strokeStyle = 'rgba(255,255,255,0.06)'
        ctx.lineWidth = 1
        for (let x = 0; x <= w; x += 36) {
          ctx.beginPath()
          ctx.moveTo(x, 0)
          ctx.lineTo(x, h)
          ctx.stroke()
        }
        for (let y = 0; y <= h; y += 36) {
          ctx.beginPath()
          ctx.moveTo(0, y)
          ctx.lineTo(w, y)
          ctx.stroke()
        }

        // Prune old trail points (> 1.4 s)
        const maxAge = reduceMotion ? 600 : 1400
        trailRef.current = trailRef.current.filter((p) => now - p.t <= maxAge)
        const trail = trailRef.current
        if (trail.length > 1) {
          for (let i = 1; i < trail.length; i++) {
            const age = (now - trail[i].t) / maxAge
            ctx.strokeStyle = `rgba(255, 101, 43, ${Math.max(0.08, 0.72 * (1 - age))})`
            ctx.lineWidth = 1.6
            ctx.beginPath()
            ctx.moveTo(trail[i - 1].x, trail[i - 1].y)
            ctx.lineTo(trail[i].x, trail[i].y)
            ctx.stroke()
          }
        }

        // Recent click markers on pad
        const tSession = now - sessionStartRef.current
        for (const c of clicksRef.current.slice(-12)) {
          const age = tSession - c.tMs
          if (age >= 0 && age <= 2500) {
            const alpha = Math.max(0.12, 1 - age / 2500)
            const r = reduceMotion ? 6 : 6 + (age / 2500) * 14
            ctx.strokeStyle = `rgba(241, 239, 233, ${alpha})`
            ctx.lineWidth = 1.3
            ctx.beginPath()
            ctx.arc(c.x, c.y, r, 0, Math.PI * 2)
            ctx.stroke()
          }
        }

        // Active crosshair reticle
        if (isActive || countersRef.current.totalEvents > 0) {
          const { x, y } = cursorRef.current
          ctx.strokeStyle = countersRef.current.buttonDown
            ? '#ff652b'
            : 'rgba(241, 239, 233, 0.8)'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(x - 10, y)
          ctx.lineTo(x + 10, y)
          ctx.moveTo(x, y - 10)
          ctx.lineTo(x, y + 10)
          ctx.stroke()
        }
      }

      const scope = waveCanvasRef.current
      if (scope) {
        const ctx = scope.getContext('2d')
        if (ctx) {
          const w = scope.width
          const h = scope.height
          ctx.clearRect(0, 0, w, h)
          const tSession = now - sessionStartRef.current
          const windowMs = 6000
          speedRingRef.current = speedRingRef.current.filter(
            (s) => tSession - s.t <= windowMs,
          )

          // Baseline axis
          ctx.strokeStyle = 'rgba(255,255,255,0.1)'
          ctx.beginPath()
          ctx.moveTo(0, h - 18)
          ctx.lineTo(w, h - 18)
          ctx.stroke()

          // Velocity envelope trace
          ctx.strokeStyle = '#aeafb1'
          ctx.lineWidth = 1.3
          ctx.beginPath()
          const samples = speedRingRef.current
          for (let i = 0; i < samples.length; i++) {
            const x = ((samples[i].t - (tSession - windowMs)) / windowMs) * w
            const norm = Math.min(1, samples[i].v / 1800)
            const y = h - 18 - norm * (h - 28)
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.stroke()

          // Click impulses overlaid in hot orange
          for (const c of clicksRef.current) {
            const dt = tSession - c.tMs
            if (dt >= 0 && dt <= windowMs) {
              const x = ((c.tMs - (tSession - windowMs)) / windowMs) * w
              ctx.strokeStyle = '#ff652b'
              ctx.lineWidth = 2
              ctx.beginPath()
              ctx.moveTo(x, h - 18)
              ctx.lineTo(x, 12)
              ctx.stroke()
            }
          }
        }
      }
    },
    [],
  )

  // Observe prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReducedMotion(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // Handle tab visibility and page lifecycle privacy guarantees
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && session === 'active') {
        countersRef.current.buttonDown = false
        setSession('stopped')
        setNotice(
          'Capture stopped automatically when the tab became hidden.',
        )
      }
    }
    const onPageHide = () => {
      clearBuffers()
      setSession('idle')
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [clearBuffers, session])

  // Clear buffers on unmount
  useEffect(() => () => clearBuffers(), [clearBuffers])

  // Single rAF loop for active visual updates & throttled HUD synchronization
  useEffect(() => {
    if (session !== 'active') {
      drawPadAndScope(
        stoppedAtRef.current ?? performance.now(),
        false,
        reducedMotion,
      )
      return
    }
    let rafId = 0
    const frameInterval = reducedMotion ? 240 : 16
    let lastDraw = 0

    const tick = (now: number) => {
      if (now - lastDraw >= frameInterval) {
        lastDraw = now
        drawPadAndScope(now, true, reducedMotion)
      }
      const idleMs =
        lastActivityRef.current > 0 ? now - lastActivityRef.current : 0
      if (
        dirtyHudRef.current ||
        now - lastHudSyncRef.current >= 140
      ) {
        dirtyHudRef.current = false
        lastHudSyncRef.current = now
        const c = countersRef.current
        let statusLabel = 'Active · awaiting movement'
        if (c.buttonDown) statusLabel = 'Button pressed'
        else if (idleMs > 800 && c.totalEvents > 0)
          statusLabel = `Short pause (${(idleMs / 1000).toFixed(1)} s)`
        else if (c.speedPx > 25) statusLabel = 'Moving inside pad'
        else if (c.clickCount > 0) statusLabel = 'Active · ready'

        setHud({
          totalEvents: c.totalEvents,
          moveCount: c.moveCount,
          clickCount: c.clickCount,
          speedPx: Math.round(c.speedPx),
          peakSpeedPx: Math.round(c.peakSpeedPx),
          buttonDown: c.buttonDown,
          idleMs: Math.round(idleMs),
          inputKind: c.inputKind,
          statusLabel,
        })
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [drawPadAndScope, mode, reducedMotion, session])

  const startSession = () => {
    setError('')
    setNotice('')
    setUseDemo(false)
    const now = performance.now()
    if (session === 'idle') {
      clearBuffers()
      sessionStartRef.current = now
    } else if (sessionStartRef.current === 0) {
      sessionStartRef.current = now
    } else if (stoppedAtRef.current !== null) {
      sessionStartRef.current += now - stoppedAtRef.current
    }
    stoppedAtRef.current = null
    lastActivityRef.current = now
    setSession('active')
  }

  const stopSession = () => {
    stoppedAtRef.current = performance.now()
    countersRef.current.buttonDown = false
    setSession('stopped')
    setHud((prev) => ({
      ...prev,
      buttonDown: false,
      statusLabel: 'Stopped · data frozen locally',
    }))
    setNotice('Capture stopped. Event listeners detached; data remains local.')
  }

  const resetSession = () => {
    clearBuffers()
    setError('')
    setNotice('Temporary interaction data cleared from browser memory.')
    setSession('idle')
  }

  const padCoords = (clientX: number, clientY: number) => {
    const pad = padCanvasRef.current
    if (!pad) return { x: 180, y: 110 }
    const rect = pad.getBoundingClientRect()
    const scaleX = pad.width / Math.max(1, rect.width)
    const scaleY = pad.height / Math.max(1, rect.height)
    return {
      x: Math.max(0, Math.min(pad.width, (clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(pad.height, (clientY - rect.top) * scaleY)),
    }
  }

  const toKind = (pType: string): InputKind =>
    pType === 'touch' || pType === 'pen' ? pType : 'mouse'

  const recordClick = (x: number, y: number, kind: InputKind) => {
    const now = performance.now()
    const tMs = Math.max(0, now - sessionStartRef.current)
    const prev = clicksRef.current[clicksRef.current.length - 1]
    const iciMs = prev ? Math.max(1, tMs - prev.tMs) : null
    const evt: ClickEvent = {
      id: countersRef.current.clickCount + 1,
      tMs,
      x,
      y,
      speedPx: countersRef.current.speedPx,
      iciMs,
      kind,
    }
    const next = [...clicksRef.current.slice(-47), evt]
    clicksRef.current = next
    countersRef.current.clickCount += 1
    countersRef.current.totalEvents += 1
    countersRef.current.inputKind = kind
    lastActivityRef.current = now
    dirtyHudRef.current = true
    setClicks(next)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (session !== 'active') return
    const now = performance.now()
    const { x, y } = padCoords(e.clientX, e.clientY)
    cursorRef.current = { x, y }
    const prev = lastMoveRef.current
    let speed = 0
    if (prev) {
      const dtSec = Math.max(0.002, (now - prev.t) / 1000)
      const dist = Math.hypot(x - prev.x, y - prev.y)
      speed = dist / dtSec
    }
    lastMoveRef.current = { x, y, t: now }
    lastActivityRef.current = now
    trailRef.current.push({ x, y, t: now })
    if (trailRef.current.length > 90) trailRef.current.shift()

    const tSession = now - sessionStartRef.current
    speedRingRef.current.push({ t: tSession, v: speed })
    if (speedRingRef.current.length > 240) speedRingRef.current.shift()

    const c = countersRef.current
    c.moveCount += 1
    c.totalEvents += 1
    c.speedPx = speed
    if (speed > c.peakSpeedPx) c.peakSpeedPx = speed
    c.inputKind = toKind(e.pointerType)
    dirtyHudRef.current = true
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (session !== 'active') return
    const now = performance.now()
    const { x, y } = padCoords(e.clientX, e.clientY)
    cursorRef.current = { x, y }
    lastMoveRef.current = { x, y, t: now }
    lastActivityRef.current = now
    countersRef.current.buttonDown = true
    countersRef.current.totalEvents += 1
    countersRef.current.inputKind = toKind(e.pointerType)
    dirtyHudRef.current = true
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (session !== 'active') return
    countersRef.current.buttonDown = false
    countersRef.current.totalEvents += 1
    countersRef.current.inputKind = toKind(e.pointerType)
    lastActivityRef.current = performance.now()
    dirtyHudRef.current = true
  }

  const handlePadClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (session !== 'active') return
    const { x, y } = padCoords(e.clientX, e.clientY)
    // Keyboard activation of click has detail === 0 and clientX/Y === 0
    const isKeyboardFallback = e.detail === 0 && e.clientX === 0 && e.clientY === 0
    const kind: InputKind = isKeyboardFallback
      ? 'keyboard'
      : countersRef.current.inputKind
    recordClick(isKeyboardFallback ? cursorRef.current.x : x, isKeyboardFallback ? cursorRef.current.y : y, kind)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (e.key === 'Escape' && session === 'active') {
      e.preventDefault()
      stopSession()
      return
    }
    if (session !== 'active') return
    const pad = padCanvasRef.current
    const w = pad?.width ?? 560
    const h = pad?.height ?? 220
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      const step = 18
      const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0
      const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0
      const nx = Math.max(8, Math.min(w - 8, cursorRef.current.x + dx))
      const ny = Math.max(8, Math.min(h - 8, cursorRef.current.y + dy))
      cursorRef.current = { x: nx, y: ny }
      const now = performance.now()
      trailRef.current.push({ x: nx, y: ny, t: now })
      speedRingRef.current.push({ t: now - sessionStartRef.current, v: 420 })
      countersRef.current.moveCount += 1
      countersRef.current.totalEvents += 1
      countersRef.current.speedPx = 420
      countersRef.current.peakSpeedPx = Math.max(
        countersRef.current.peakSpeedPx,
        420,
      )
      countersRef.current.inputKind = 'keyboard'
      lastActivityRef.current = now
      dirtyHudRef.current = true
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      recordClick(cursorRef.current.x, cursorRef.current.y, 'keyboard')
    }
  }

  const activeClicks = useMemo(
    () => (useDemo && clicks.length === 0 ? demoClicks() : clicks),
    [clicks, useDemo],
  )

  const classification = useMemo(
    () => classifyClicks(activeClicks, thresholds),
    [activeClicks, thresholds],
  )

  const representation = useMemo(() => {
    const endMs =
      activeClicks.length > 0
        ? Math.max(2000, activeClicks[activeClicks.length - 1].tMs + 250)
        : 2000
    return buildRepresentations(activeClicks, endMs)
  }, [activeClicks])

  // Render Mode B synthetic event waveform canvas whenever representation updates
  useEffect(() => {
    const canvas = synthWaveCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = canvas.width
    const h = canvas.height
    ctx.clearRect(0, 0, w, h)

    ctx.strokeStyle = 'rgba(255,255,255,0.08)'
    ctx.beginPath()
    ctx.moveTo(0, h / 2)
    ctx.lineTo(w, h / 2)
    ctx.stroke()

    const s = representation.samples
    ctx.strokeStyle = activeClicks.length ? '#ff652b' : '#555'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    const step = Math.max(1, Math.floor(s.length / w))
    for (let x = 0; x < w; x++) {
      const idx = Math.min(s.length - 1, Math.floor((x / w) * s.length))
      let peak = 0
      for (let j = 0; j < step && idx + j < s.length; j++) {
        const v = s[idx + j]
        if (Math.abs(v) > Math.abs(peak)) peak = v
      }
      const y = h / 2 - peak * (h * 0.42)
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.stroke()
  }, [activeClicks.length, mode, representation])

  const [specAt, setSpecAt] = useState<number | null>(null)
  const spectrumRows = useMemo(
    () => representation.freqsHz.map((f, i) => [f, representation.spectrumDb[i]]),
    [representation],
  )
  const specYs = spectrumRows.map((r) => r[1])
  const specLo = Math.min(...specYs)
  const rawHi = Math.max(...specYs)
  const specHi = rawHi === specLo ? specLo + 10 : rawHi
  const specY = (n: number) => 100 - ((n - specLo) / (specHi - specLo || 1)) * 100
  const specX = (i: number) => (i / Math.max(1, spectrumRows.length - 1)) * 1000
  const specRow = specAt === null ? null : spectrumRows[specAt]

  const challengeMatched =
    targetChallenge !== 'Free exploration' &&
    classification.label === targetChallenge

  return (
    <div className="playground-shell">
      <div
        className="instrument-switch"
        role="tablist"
        aria-label="Mouse playground instruments"
      >
        <button
          type="button"
          role="tab"
          aria-selected={workspace === 'knock'}
          aria-pressed={workspace === 'knock'}
          onClick={() => setWorkspace('knock')}
        >
          Live Knock Detection Lab (Hardware / Sim)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={workspace === 'browser'}
          aria-pressed={workspace === 'browser'}
          onClick={() => setWorkspace('browser')}
        >
          Browser Event Explorer (Modes A / B / C)
        </button>
      </div>
      {workspace === 'knock' ? (
        <KnockLab />
      ) : (
        <div className="layout playground">
      <div className="stack sidebar">
        <section>
          <h2>Session &amp; privacy</h2>
          <p>
            Explicit consent required. Observes standard browser pointer/mouse
            events <strong>only inside the capture pad</strong>. Zero network
            requests, zero cookies, zero storage persistence.
          </p>
          <div className="pair">
            <button
              type="button"
              className="primary"
              disabled={session === 'active'}
              onClick={startSession}
            >
              {session === 'stopped' ? 'Resume session' : 'Start session'}
            </button>
            <button
              type="button"
              disabled={session !== 'active'}
              onClick={stopSession}
            >
              Stop
            </button>
          </div>
          <button
            type="button"
            disabled={session === 'idle' && clicks.length === 0 && !useDemo}
            onClick={resetSession}
          >
            Reset &amp; clear data
          </button>
          <div className="stat" aria-live="polite">
            State: <strong>{session.toUpperCase()}</strong>
            <br />
            Input: {hud.inputKind} · {hud.statusLabel}
          </div>
          {notice && <small>{notice}</small>}
          {error && <p role="alert">{error}</p>}
        </section>

        <section>
          <h2>Interaction mode</h2>
          <div className="mode-tabs" role="tablist" aria-label="Playground modes">
            {(
              [
                ['activity', 'Mode A · Live Mouse Activity'],
                ['taps', 'Mode B · Tap & Knock Detection'],
                ['privacy', 'Mode C · Signal & Privacy Explorer'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={mode === key}
                aria-pressed={mode === key}
                onClick={() => setMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <small>
            Captured locally: cursor delta, speed, button state, click
            timestamps, inter-click intervals. No microphone, no hardware optical
            frames.
          </small>
        </section>

        {mode === 'taps' && (
          <section>
            <h2>Pattern thresholds</h2>
            <label>
              Challenge target
              <select
                value={targetChallenge}
                onChange={(e) =>
                  setTargetChallenge(
                    e.target.value as (typeof TARGET_PATTERNS)[number],
                  )
                }
              >
                {TARGET_PATTERNS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Double-click max gap ({thresholds.doubleClickMaxMs} ms)
              <input
                type="range"
                min={150}
                max={600}
                step={10}
                value={thresholds.doubleClickMaxMs}
                onChange={(e) =>
                  setThresholds((t) => ({
                    ...t,
                    doubleClickMaxMs: Number(e.target.value),
                  }))
                }
              />
            </label>
            <label>
              Burst grouping window ({thresholds.burstGapMs} ms)
              <input
                type="range"
                min={300}
                max={1200}
                step={25}
                value={thresholds.burstGapMs}
                onChange={(e) =>
                  setThresholds((t) => ({
                    ...t,
                    burstGapMs: Number(e.target.value),
                  }))
                }
              />
            </label>
            <label>
              Rhythm CV tolerance ({thresholds.rhythmCvMax.toFixed(2)})
              <input
                type="range"
                min={0.05}
                max={0.5}
                step={0.01}
                value={thresholds.rhythmCvMax}
                onChange={(e) =>
                  setThresholds((t) => ({
                    ...t,
                    rhythmCvMax: Number(e.target.value),
                  }))
                }
              />
            </label>
          </section>
        )}
      </div>

      <div className="stack monitor">
        {mode !== 'privacy' && (
          <section>
            <div className="playground-head">
              <h2>
                Interactive capture pad{' '}
                <span>
                  {session === 'active'
                    ? 'Listening inside pad'
                    : session === 'stopped'
                      ? 'Paused'
                      : 'Press Start session'}
                </span>
              </h2>
              <small>
                Mouse, touch, pen, or keyboard (Arrow keys move · Space/Enter
                clicks · Esc stops)
              </small>
            </div>
            <div
              className={
                session === 'active' ? 'pad-frame is-active' : 'pad-frame'
              }
            >
              <canvas
                ref={padCanvasRef}
                width={640}
                height={220}
                tabIndex={0}
                role="application"
                aria-label="Mouse interaction capture pad. Start session then move or click, or use Arrow keys and Space or Enter."
                className="capture-pad"
                style={{ touchAction: session === 'active' ? 'none' : 'pan-y' }}
                onPointerMove={handlePointerMove}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onClick={handlePadClick}
                onKeyDown={handleKeyDown}
              />
              {session === 'idle' && (
                <div className="pad-overlay">
                  <p>
                    Click <strong>Start session</strong> to test live browser
                    pointer telemetry locally.
                  </p>
                </div>
              )}
            </div>
            <div className="ticks">
              <span>Events: {hud.totalEvents}</span>
              <span>Moves: {hud.moveCount}</span>
              <span>Clicks: {hud.clickCount}</span>
              <span>Speed: {hud.speedPx} px/s</span>
              <span>Peak: {hud.peakSpeedPx} px/s</span>
            </div>
          </section>
        )}

        {mode === 'activity' && (
          <>
            <section>
              <h2>
                Movement velocity &amp; click impulses{' '}
                <small>Rolling 6 s · local only</small>
              </h2>
              <canvas
                ref={waveCanvasRef}
                width={640}
                height={130}
                className="scope-canvas"
                aria-label="Real-time pointer velocity and click impulse timeline"
              />
              <div className="ticks">
                <span>−6.0 s</span>
                <span>Gray: pointer speed · Orange: click impulse</span>
                <span>Now</span>
              </div>
              <small>
                Uses browser Pointer Events only. Cannot read raw optical sensor
                frames, DPI registers, or USB hardware telemetry.
              </small>
            </section>

            <section>
              <h2>Click timeline &amp; inter-click intervals</h2>
              {clicks.length === 0 ? (
                <p>
                  No clicks recorded yet. Start a session and click inside the
                  pad to inspect timestamps and intervals.
                </p>
              ) : (
                <div className="ici-strip" aria-live="polite">
                  {clicks.slice(-10).map((c) => (
                    <div className="stat" key={c.id}>
                      #{c.id} · {(c.tMs / 1000).toFixed(2)} s · {c.kind}
                      <br />
                      {c.iciMs !== null ? `ICI ${Math.round(c.iciMs)} ms` : 'Initial'} ·{' '}
                      {Math.round(c.speedPx)} px/s
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {mode === 'taps' && (
          <>
            <section>
              <h2>
                Detected pattern{' '}
                <b aria-live="polite">{classification.label}</b>
              </h2>
              <div className="pair">
                <div className="stat">
                  Status: {classification.status}
                  <br />
                  {classification.detail}
                </div>
                <div className="stat">
                  Burst clicks: {classification.recentCount} · Mean ICI:{' '}
                  {classification.meanIciMs
                    ? `${Math.round(classification.meanIciMs)} ms`
                    : '—'}
                  <br />
                  {challengeMatched
                    ? `Challenge matched: ${targetChallenge}`
                    : targetChallenge === 'Free exploration'
                      ? 'Free exploration mode'
                      : `Target: ${targetChallenge}`}
                </div>
              </div>
              <small>
                Heuristic timing rule match from configurable thresholds — not a
                calibrated statistical probability or ML classifier.
              </small>
            </section>

            <section>
              <h2>
                Generated synthetic event waveform{' '}
                <small>Trailing 2.0 s · illustrative pulses</small>
              </h2>
              <canvas
                ref={synthWaveCanvasRef}
                width={640}
                height={130}
                className="scope-canvas"
                aria-label="Synthetic event waveform generated from detected click timing"
              />
              <div className="ticks">
                <span>0.0 s</span>
                <span>
                  Carrier band encoded from click speed (280 Hz slow / 680 Hz
                  fast)
                </span>
                <span>2.0 s</span>
              </div>
              <p className="limitation-note">
                <strong>Physical knock limitation:</strong> Ordinary browser
                click events only detect switch actuation. Physical knocks on the
                mouse body or desk vibrations cannot be detected without
                hardware sensors, and no microphone is used.
              </p>
            </section>
          </>
        )}

        {mode === 'privacy' && (
          <>
            <section>
              <div className="playground-head">
                <h2>
                  Signal &amp; privacy explorer{' '}
                  <span>
                    {useDemo && clicks.length === 0
                      ? 'Sample demonstration'
                      : clicks.length > 0
                        ? 'Your local session'
                        : 'No session data yet'}
                  </span>
                </h2>
                {clicks.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setUseDemo((v) => !v)}
                  >
                    {useDemo ? 'Hide sample pattern' : 'Load sample pattern'}
                  </button>
                )}
              </div>
              <p>
                Every click in your trailing 2.0 s window drives a synthetic
                waveform whose carrier frequency reflects pointer speed at click
                time (280 Hz when slow, 680 Hz when fast). Compare what survives
                in each representation below.
              </p>
            </section>

            <section>
              <div className="explorer-grid">
                <div className="explorer-col">
                  <h3>1. Detailed representation</h3>
                  <small>
                    Exact click timing, individual ICIs &amp; synthetic spectrum (0–1,000 Hz)
                  </small>
                  <figure className="trace">
                    <div className="plot">
                      <div className="axis">
                        {[specHi, (specHi + specLo) / 2, specLo].map((v, i) => (
                          <span key={i}>{Number(v.toPrecision(3))}</span>
                        ))}
                      </div>
                      <div
                        className="scope"
                        role="slider"
                        tabIndex={0}
                        aria-label="Synthetic frequency spectrum in Hz and dB"
                        aria-valuemin={0}
                        aria-valuemax={spectrumRows.length - 1}
                        aria-valuenow={specAt ?? 0}
                        aria-valuetext={
                          specRow
                            ? `${specRow[0].toFixed(1)} Hz, ${specRow[1].toFixed(1)} dB`
                            : `${spectrumRows[0][0].toFixed(1)} Hz`
                        }
                        onFocus={() => setSpecAt((v) => v ?? 0)}
                        onBlur={() => setSpecAt(null)}
                        onKeyDown={(e) => {
                          if (
                            ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(
                              e.key,
                            )
                          ) {
                            e.preventDefault()
                            setSpecAt(
                              e.key === 'Home'
                                ? 0
                                : e.key === 'End'
                                  ? spectrumRows.length - 1
                                  : Math.min(
                                      spectrumRows.length - 1,
                                      Math.max(
                                        0,
                                        (specAt ?? 0) +
                                          (e.key === 'ArrowRight' ? 1 : -1),
                                      ),
                                    ),
                            )
                          }
                        }}
                        onPointerDown={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect()
                          const f = (e.clientX - rect.left) / rect.width
                          setSpecAt(
                            Math.round(
                              Math.max(0, Math.min(1, f)) *
                                (spectrumRows.length - 1),
                            ),
                          )
                        }}
                        onPointerMove={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect()
                          const f = (e.clientX - rect.left) / rect.width
                          setSpecAt(
                            Math.round(
                              Math.max(0, Math.min(1, f)) *
                                (spectrumRows.length - 1),
                            ),
                          )
                        }}
                        onPointerLeave={(e) => {
                          if (e.pointerType === 'mouse') setSpecAt(null)
                        }}
                      >
                        <svg
                          width="100%"
                          height="100%"
                          viewBox="0 0 1000 100"
                          preserveAspectRatio="none"
                          aria-hidden="true"
                        >
                          <polyline
                            vectorEffect="non-scaling-stroke"
                            strokeWidth={1.7}
                            stroke="#ff702e"
                            fill="none"
                            points={spectrumRows
                              .map((r, i) => `${specX(i)},${specY(r[1])}`)
                              .join(' ')}
                          />
                        </svg>
                        {specRow && (
                          <div
                            className="cursor"
                            style={{ left: `${specX(specAt!) / 10}%` }}
                          >
                            <output
                              style={
                                specAt! >= spectrumRows.length / 2
                                  ? { right: 4 }
                                  : { left: 4 }
                              }
                            >
                              {specRow[0].toFixed(1)} Hz
                              <br />
                              {specRow[1].toFixed(1)} dB
                            </output>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="ticks">
                      <span>0 Hz</span>
                      <span>500 Hz</span>
                      <span>1000 Hz</span>
                    </div>
                    <small>Hz · synthetic STFT magnitude (dB)</small>
                  </figure>
                  <div className="stat">
                    Clicks in window: {representation.clicksInWindow.length}
                    <br />
                    Peak synthetic carrier:{' '}
                    {representation.peakFreqHz !== null
                      ? `${representation.peakFreqHz.toFixed(1)} Hz`
                      : '—'}
                    <br />
                    ICIs (ms):{' '}
                    {representation.clicksInWindow
                      .map((c) => (c.iciMs ? Math.round(c.iciMs) : '—'))
                      .join(', ') || 'None'}
                  </div>
                </div>

                <div className="explorer-col">
                  <h3>2. Coarse temporal representation</h3>
                  <small>
                    40 fixed 50 ms RMS-like activity bins &amp; burst count only
                  </small>
                  <div
                    className="rms-bars"
                    role="img"
                    aria-label="40 coarse 50 ms RMS activity bins"
                  >
                    {representation.binRms.map((val, idx) => (
                      <span
                        key={idx}
                        title={`Bin ${idx + 1} (${idx * 50}–${(idx + 1) * 50} ms): ${val.toFixed(3)}`}
                        style={{
                          height: `${Math.min(100, Math.max(3, val * 260))}%`,
                        }}
                      />
                    ))}
                  </div>
                  <div className="ticks">
                    <span>0 ms</span>
                    <span>40 x 50 ms windows</span>
                    <span>2000 ms</span>
                  </div>
                  <div className="stat">
                    Estimated burst count: {representation.estimatedBursts}
                    <br />
                    Active 50 ms bins: {representation.activeBins} / 40
                    <br />
                    Spectral carrier &amp; sub-50 ms phase: Discarded
                  </div>
                </div>
              </div>
            </section>

            <section>
              <h2>What is retained vs. discarded</h2>
              <table>
                <thead>
                  <tr>
                    <th>Attribute</th>
                    <th>Detailed spectrum + ICIs</th>
                    <th>50 ms RMS bins</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Coarse burst / click count (utility)</td>
                    <td>Retained</td>
                    <td>Retained ({representation.estimatedBursts} bursts)</td>
                  </tr>
                  <tr>
                    <td>Individual click micro-timing</td>
                    <td>Retained (ms precision)</td>
                    <td>Quantized to 50 ms windows</td>
                  </tr>
                  <tr>
                    <td>Synthetic carrier / speed proxy</td>
                    <td>Exposed (spectral peaks)</td>
                    <td>Suppressed across 50 ms averaging</td>
                  </tr>
                </tbody>
              </table>
              <small>
                Educational demonstration using browser events only — not a
                replacement for Protocol CUHM 0.1, not real optical-mouse
                side-channel capture, and not a formal privacy guarantee.
              </small>
            </section>
          </>
        )}
      </div>
    </div>
      )}
    </div>
  )
}
