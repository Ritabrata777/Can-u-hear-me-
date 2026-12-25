import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { Header, Hero } from './Hero'
import { MousePlayground } from './MousePlayground'
import { SignalLab, Studies } from './workspaces'
import './style.css'
import './platform.css'
import './foldable.css'
import errorPlot from '../../figures/noise_error.png'
import timing from '../../figures/burst_timing.png'
import spectrum from '../../figures/frequency.png'

const repo = 'https://github.com/Ritabrata777/Can-u-hear-me-'
const preprint =
  'https://www.researchgate.net/publication/419758576_Can_U_Hear_Me_Evaluating_Temporal_Energy_Summaries_for_Event_Utility_and_Carrier-Band_Disclosure_in_Synthetic_Sensor_Signals'
const figures = [
  [
    errorPlot,
    'Waveform fidelity',
    'Mean RMSE against matched clean PCM across 840 training families. Similar error at 10 dB can hide differences in the distribution of noise across frequencies.',
  ],
  [
    timing,
    'Burst timing',
    'Two three-burst training examples. The time axis shows when energy appears. The vertical position of each burst reveals its frequency band.',
  ],
  [
    spectrum,
    'Frequency analysis',
    'Welch spectra for the same two examples. The peaks distinguish their carrier bands, while averaging obscures the timing of individual bursts.',
  ],
]
const protocol = [
  [
    'Generate',
    'Draw two-second signals at 8 kHz. Combine one, two or three bursts with a low or high carrier band.',
  ],
  [
    'Observe',
    'Add white or colored noise, then quantize the samples. All three representations use the same observation.',
  ],
  [
    'Extract',
    'Pool spectral power into 20 time slices. Measure energy in 50 ms windows and across the full clip.',
  ],
  [
    'Compare',
    'Use each representation separately to predict burst count and carrier band. Only the extracted features enter the models.',
  ],
  [
    'Evaluate',
    'Fit on training families. Select logistic regression strength by validation log loss, then evaluate on 180 held-out families.',
  ],
  [
    'Interpret',
    'Compare paired predictions with 2,000 bootstrap draws. Lower band accuracy alone cannot establish privacy.',
  ],
]
function Plate() {
  const [idx, set] = useState(0),
    dialog = useRef<HTMLDialogElement>(null)
  const [src, name, desc] = figures[idx]
  return (
    <article id="figures">
      <Label n="06">Research figures</Label>
      <div className="gallery">
        {figures.map((f, i) => (
          <button key={f[1]} aria-pressed={i === idx} onClick={() => set(i)}>
            0{i + 1}　{f[1]}
          </button>
        ))}
      </div>
      <figure>
        <button
          className="plate"
          aria-label={'Enlarge ' + name}
          onClick={() => dialog.current?.showModal()}
        >
          <img loading="lazy" key={src} src={src} alt={name} />
        </button>
        <figcaption aria-live="polite">
          <small>
            MS01 / Training split
            <br />
            Descriptive figures only
          </small>
          <p>{desc}</p>
          <button onClick={() => dialog.current?.showModal()}>Enlarge ↗</button>
        </figcaption>
      </figure>
      <dialog ref={dialog} aria-label={name}>
        <button onClick={() => dialog.current?.close()}>Close ×</button>
        <img loading="lazy" src={src} alt={name} />
        <p>{desc}</p>
      </dialog>
    </article>
  )
}
function Label({ n, children }: { n: string; children: string }) {
  return (
    <div className="label mono">
      <span>
        <b>{n}</b>　/　{children}
      </span>
      <span>+</span>
    </div>
  )
}
function Diagram() {
  return (
    <figure className="diagram">
      <svg
        viewBox="0 0 720 250"
        role="img"
        aria-label="Illustration of three bursts and their coarser energy envelope"
      >
        {[0, 1, 2].map((i) => (
          <g key={i} transform={'translate(' + i * 240 + ',0)'}>
            {Array.from({ length: 110 }, (_, k) => {
              const x = (k - 55) / 55,
                amp = 86 * Math.exp(-x * x * 5)
              return (
                <line
                  key={k}
                  x1={k * 2.18}
                  x2={k * 2.18}
                  y1={125 - amp * Math.abs(Math.sin(k * 0.6))}
                  y2={125 + amp * Math.abs(Math.sin(k * 0.6))}
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
              )
            })}
            {Array.from({ length: 12 }, (_, k) => (
              <rect
                key={k}
                x={k * 20}
                y={125 - 100 * Math.exp(-((k - 5.5) ** 2) / 7)}
                width="20"
                height="5"
                fill="var(--hot)"
              />
            ))}
          </g>
        ))}
      </svg>
      <figcaption className="mono">
        Illustration　/　Three bursts <span>Windowed energy</span>
      </figcaption>
    </figure>
  )
}
function App() {
  useEffect(() => {
    const observer = new IntersectionObserver(
      (items) =>
        items.forEach((item) => {
          if (item.isIntersecting) {
            item.target.classList.add('visible')
            observer.unobserve(item.target)
          }
        }),
      { rootMargin: '0px 0px 5%' },
    )
    document
      .querySelectorAll('article h2.title,.diagram')
      .forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])
  return (
    <>
      <a className="skip" href="#laboratory">
        Skip to laboratory
      </a>
      <Header />
      <main>
        <Hero />
        <article id="research" className="light">
          <Label n="01">Research question</Label>
          <h2 className="title">
            How much information can a signal reveal, even when its original
            form is <em>never directly observed?</em>
          </h2>
          <div className="intro">
            <Diagram />
            <p>
              Imagine you only need to count bursts of sound. Could the same
              measurements tell you which frequencies produced them?
              <br />
              <br />
              We test that question by giving a classifier three different
              summaries of the same synthetic signal.
            </p>
          </div>
        </article>
        <article id="playground">
          <Label n="02">Mouse playground</Label>
          <h2 className="title">
            Can your mouse <em>tell a story?</em>
          </h2>
          <MousePlayground />
        </article>
        <article id="laboratory">
          <Label n="03">Local workspace</Label>
          <h2 className="title">Signal laboratory</h2>
          <SignalLab />
        </article>
        <article id="experiments">
          <Label n="04">Synthetic classification</Label>
          <h2 className="title">
            Experiments <em>&amp;</em> privacy
          </h2>
          <Studies />
        </article>
        <article id="method" className="light">
          <Label n="05">Research methodology</Label>
          <div className="method">
            <h2 className="title">
              From signal
              <br />
              to <em>evidence.</em>
            </h2>
            <ol>
              {protocol.map(([name, desc], i) => (
                <li key={name}>
                  <small>0{i + 1}</small>
                  <div>
                    <h3>{name}</h3>
                    <p>{desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </article>
        <Plate />
        <article id="about">
          <Label n="07">About the project</Label>
          <div className="intro">
            <h2 className="title">
              A local <em>research</em>
              <br /> prototype.
            </h2>
            <div>
              <p>
                CAN U HEAR ME? explores how signal processing changes what a
                model can predict. The optical mouse is a visual reference to
                Mic-E-Mouse. The opening animation is an illustration.
              </p>
              <p>
                Every classifier uses synthetic data. Only the laboratory
                accepts explicitly consented WAV files for temporary,
                descriptive inspection. No microphone capture, hardware
                measurements or speech recovery are involved.
              </p>
            </div>
          </div>
        </article>
      </main>
      <footer>
        <div className="links">
          <a
            href={repo + '/blob/main/RESEARCH.md'}
            target="_blank"
            rel="noopener noreferrer"
          >
            Research protocol ↗
          </a>
          <a
            href={repo + '/blob/main/benchmark.json'}
            target="_blank"
            rel="noopener noreferrer"
          >
            Benchmark data &nearr;
          </a>
          <a href={repo} target="_blank" rel="noopener noreferrer">
            GitHub ↗
          </a>
          <a href={preprint} target="_blank" rel="noopener noreferrer">
            ResearchGate ↗
          </a>
          <a
            href={repo + '/blob/main/RESEARCH.md#method-references'}
            target="_blank"
            rel="noopener noreferrer"
          >
            Technical references ↗
          </a>
          <a href="#top">Back to top ↑</a>
        </div>
        <strong>
          CAN U HEAR ME<span>?</span>
        </strong>
        <div className="label mono">
          <span>Even a summary can carry a signal.</span>
          <span>CUHM v0.1.0</span>
        </div>
      </footer>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
