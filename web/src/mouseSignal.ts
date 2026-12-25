/**
 * Pure frontend browser-event signal synthesis, heuristic click-pattern
 * classification, and detailed-vs-coarse representation summaries.
 *
 * Educational demonstration only: operates exclusively on standard browser
 * pointer/mouse/keyboard events in memory. Does not access hardware optical
 * sensors, microphones, or Protocol CUHM 0.1 ML pipelines.
 */

export type InputKind = 'mouse' | 'touch' | 'pen' | 'keyboard'

export type ClickEvent = {
  id: number
  tMs: number
  x: number
  y: number
  speedPx: number
  iciMs: number | null
  kind: InputKind
}

export type PatternThresholds = {
  doubleClickMaxMs: number
  burstGapMs: number
  rhythmCvMax: number
}

export type PatternClassification = {
  label:
    | 'Awaiting clicks'
    | 'Single click'
    | 'Double click'
    | 'Rapid repeated clicks'
    | 'Rhythmic click pattern'
    | 'Irregular click pattern'
    | 'Separated clicks'
  status: 'Insufficient samples' | 'Strong threshold match' | 'Borderline timing'
  detail: string
  recentCount: number
  meanIciMs: number | null
  cvIci: number | null
}

export type RepresentationSummary = {
  windowMs: number
  sampleRateHz: number
  samples: Float32Array
  freqsHz: number[]
  spectrumDb: number[]
  binMs: number
  binRms: number[]
  estimatedBursts: number
  activeBins: number
  peakFreqHz: number | null
  clicksInWindow: ClickEvent[]
}

export const DEFAULT_THRESHOLDS: PatternThresholds = {
  doubleClickMaxMs: 320,
  burstGapMs: 650,
  rhythmCvMax: 0.22,
}

export const SAMPLE_WINDOW_MS = 2000
export const SYNTH_FS_HZ = 2000
export const BIN_MS = 50

/**
 * Group clicks into the latest active burst separated by `burstGapMs`,
 * then classify using deterministic inter-click interval thresholds.
 */
export function classifyClicks(
  clicks: ClickEvent[],
  thresholds: PatternThresholds,
): PatternClassification {
  if (!clicks.length) {
    return {
      label: 'Awaiting clicks',
      status: 'Insufficient samples',
      detail: 'Perform one or more clicks in the pad to classify timing.',
      recentCount: 0,
      meanIciMs: null,
      cvIci: null,
    }
  }

  // Extract the trailing click group separated by pauses > burstGapMs.
  const group: ClickEvent[] = [clicks[clicks.length - 1]]
  for (let i = clicks.length - 2; i >= 0; i--) {
    const gap = clicks[i + 1].tMs - clicks[i].tMs
    if (gap > thresholds.burstGapMs) break
    group.unshift(clicks[i])
  }

  if (group.length === 1) {
    return {
      label: 'Single click',
      status: 'Strong threshold match',
      detail: `1 isolated click (no neighbor within ${thresholds.burstGapMs} ms).`,
      recentCount: 1,
      meanIciMs: null,
      cvIci: null,
    }
  }

  const icis: number[] = []
  for (let i = 1; i < group.length; i++) {
    icis.push(Math.max(1, group[i].tMs - group[i - 1].tMs))
  }
  const meanIci = icis.reduce((a, b) => a + b, 0) / icis.length

  if (group.length === 2) {
    const gap = icis[0]
    if (gap <= thresholds.doubleClickMaxMs) {
      const margin = Math.abs(thresholds.doubleClickMaxMs - gap)
      return {
        label: 'Double click',
        status: margin < 40 ? 'Borderline timing' : 'Strong threshold match',
        detail: `2 clicks separated by ${Math.round(gap)} ms (<= ${thresholds.doubleClickMaxMs} ms threshold).`,
        recentCount: 2,
        meanIciMs: gap,
        cvIci: 0,
      }
    }
    return {
      label: 'Separated clicks',
      status: 'Strong threshold match',
      detail: `2 clicks separated by ${Math.round(gap)} ms (> ${thresholds.doubleClickMaxMs} ms double-click cap).`,
      recentCount: 2,
      meanIciMs: gap,
      cvIci: 0,
    }
  }

  const variance =
    icis.reduce((acc, v) => acc + (v - meanIci) ** 2, 0) / icis.length
  const std = Math.sqrt(variance)
  const cv = meanIci > 0 ? std / meanIci : 0

  if (meanIci <= thresholds.doubleClickMaxMs) {
    const nearEdge =
      Math.abs(meanIci - thresholds.doubleClickMaxMs) < 35
    return {
      label: 'Rapid repeated clicks',
      status: nearEdge ? 'Borderline timing' : 'Strong threshold match',
      detail: `${group.length} rapid clicks (mean ICI ${Math.round(meanIci)} ms, CV ${cv.toFixed(2)}).`,
      recentCount: group.length,
      meanIciMs: meanIci,
      cvIci: cv,
    }
  }

  if (cv <= thresholds.rhythmCvMax) {
    const nearEdge = Math.abs(cv - thresholds.rhythmCvMax) < 0.04
    return {
      label: 'Rhythmic click pattern',
      status: nearEdge ? 'Borderline timing' : 'Strong threshold match',
      detail: `${group.length} evenly spaced clicks (mean ICI ${Math.round(meanIci)} ms, CV ${cv.toFixed(2)} <= ${thresholds.rhythmCvMax.toFixed(2)}).`,
      recentCount: group.length,
      meanIciMs: meanIci,
      cvIci: cv,
    }
  }

  return {
    label: 'Irregular click pattern',
    status:
      cv - thresholds.rhythmCvMax < 0.05
        ? 'Borderline timing'
        : 'Strong threshold match',
    detail: `${group.length} uneven clicks (mean ICI ${Math.round(meanIci)} ms, CV ${cv.toFixed(2)} > ${thresholds.rhythmCvMax.toFixed(2)}).`,
    recentCount: group.length,
    meanIciMs: meanIci,
    cvIci: cv,
  }
}

/**
 * Map a click's synthetic carrier band from pointer speed at click time so
 * Mode C can visually demonstrate how fine spectral features retain secondary
 * attributes while coarse temporal RMS bins suppress them.
 */
function syntheticCarrierHz(click: ClickEvent): number {
  return click.speedPx >= 350 ? 680 : 280
}

/**
 * Generate a 2.0 s synthetic waveform at 2,000 Hz from clicks occurring
 * within the trailing `[windowEndMs - 2000, windowEndMs]` interval, then
 * compute both a Hann-windowed magnitude spectrum and 40 x 50 ms RMS bins.
 */
export function buildRepresentations(
  clicks: ClickEvent[],
  windowEndMs: number,
): RepresentationSummary {
  const nSamples = (SAMPLE_WINDOW_MS / 1000) * SYNTH_FS_HZ // 4000
  const samples = new Float32Array(nSamples)
  const windowStartMs = windowEndMs - SAMPLE_WINDOW_MS
  const recent = clicks.filter(
    (c) => c.tMs >= windowStartMs && c.tMs <= windowEndMs,
  )

  const sigmaSec = 0.022
  for (const c of recent) {
    const centerSec = (c.tMs - windowStartMs) / 1000
    const freq = syntheticCarrierHz(c)
    const startIdx = Math.max(0, Math.floor((centerSec - 0.1) * SYNTH_FS_HZ))
    const endIdx = Math.min(
      nSamples - 1,
      Math.ceil((centerSec + 0.1) * SYNTH_FS_HZ),
    )
    for (let i = startIdx; i <= endIdx; i++) {
      const t = i / SYNTH_FS_HZ
      const dt = t - centerSec
      const env = Math.exp(-((dt / sigmaSec) ** 2))
      samples[i] += 0.65 * env * Math.sin(2 * Math.PI * freq * t)
    }
  }

  // Add tiny baseline numerical floor so log spectrum stays smooth even when idle.
  let maxAbs = 0
  for (let i = 0; i < nSamples; i++) {
    const a = Math.abs(samples[i])
    if (a > maxAbs) maxAbs = a
  }
  if (maxAbs > 1) {
    for (let i = 0; i < nSamples; i++) samples[i] /= maxAbs
  }

  // 40 coarse 50 ms RMS bins (100 samples per bin at 2000 Hz)
  const samplesPerBin = (BIN_MS / 1000) * SYNTH_FS_HZ // 100
  const numBins = Math.floor(nSamples / samplesPerBin) // 40
  const binRms: number[] = []
  for (let b = 0; b < numBins; b++) {
    let sumSq = 0
    const base = b * samplesPerBin
    for (let k = 0; k < samplesPerBin; k++) {
      const v = samples[base + k]
      sumSq += v * v
    }
    binRms.push(Math.sqrt(sumSq / samplesPerBin))
  }

  // Estimate burst count purely from coarse RMS local maxima above noise threshold.
  const threshold = 0.08
  let estimatedBursts = 0
  let activeBins = 0
  for (let b = 0; b < binRms.length; b++) {
    if (binRms[b] >= threshold) activeBins++
    const prev = b > 0 ? binRms[b - 1] : 0
    const next = b + 1 < binRms.length ? binRms[b + 1] : 0
    if (binRms[b] >= threshold && binRms[b] >= prev && binRms[b] > next) {
      estimatedBursts++
    }
  }

  // Detailed frequency representation: 256-sample Hann-windowed averaged DFT across slices
  const fftSize = 256
  const hop = 128
  const nBinsFreq = fftSize / 2 + 1 // 129 -> 0..1000 Hz
  const powerAcc = new Float64Array(nBinsFreq)
  const hann = new Float64Array(fftSize)
  let hannSum = 0
  for (let n = 0; n < fftSize; n++) {
    hann[n] = 0.5 * (1 - Math.cos((2 * Math.PI * n) / fftSize))
    hannSum += hann[n]
  }

  let frameCount = 0
  for (let offset = 0; offset + fftSize <= nSamples; offset += hop) {
    frameCount++
    for (let k = 0; k < nBinsFreq; k++) {
      let re = 0
      let im = 0
      const w = (2 * Math.PI * k) / fftSize
      for (let n = 0; n < fftSize; n++) {
        const xw = samples[offset + n] * hann[n]
        re += xw * Math.cos(w * n)
        im -= xw * Math.sin(w * n)
      }
      const mag = Math.sqrt(re * re + im * im) / hannSum
      const scaled = k > 0 && k < nBinsFreq - 1 ? mag * 2 : mag
      powerAcc[k] += scaled * scaled
    }
  }

  const freqsHz: number[] = []
  const spectrumDb: number[] = []
  let peakDb = -Infinity
  let peakFreqHz: number | null = null
  for (let k = 0; k < nBinsFreq; k++) {
    const f = (k * SYNTH_FS_HZ) / fftSize
    const avgP = frameCount > 0 ? powerAcc[k] / frameCount : 0
    const db = 10 * Math.log10(Math.max(avgP, 1e-10))
    freqsHz.push(f)
    spectrumDb.push(db)
    if (recent.length > 0 && db > peakDb && f >= 40) {
      peakDb = db
      peakFreqHz = f
    }
  }

  return {
    windowMs: SAMPLE_WINDOW_MS,
    sampleRateHz: SYNTH_FS_HZ,
    samples,
    freqsHz,
    spectrumDb,
    binMs: BIN_MS,
    binRms,
    estimatedBursts,
    activeBins,
    peakFreqHz,
    clicksInWindow: recent,
  }
}

/**
 * Deterministic sample click sequence for visitors exploring Mode C immediately.
 */
export function demoClicks(): ClickEvent[] {
  return [
    { id: 1, tMs: 320, x: 140, y: 120, speedPx: 540, iciMs: null, kind: 'mouse' },
    { id: 2, tMs: 810, x: 210, y: 140, speedPx: 120, iciMs: 490, kind: 'mouse' },
    { id: 3, tMs: 1320, x: 280, y: 110, speedPx: 490, iciMs: 510, kind: 'mouse' },
  ]
}
