import { useEffect, useRef } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
gsap.registerPlugin(ScrollTrigger)

function signal(canvas: HTMLCanvasElement, p: number) {
  const ctx = canvas.getContext('2d')!,
    w = canvas.width,
    h = canvas.height
  const e = gsap.utils.clamp(0, 1, (p - 0.49) * 4)
  ctx.clearRect(0, 0, w, h)
  ctx.save()
  ctx.translate(w / 2, h * (0.575 - 0.075 * e))
  ctx.scale(1 + e * 0.2, 1)
  for (let j = 0; j < 19; j++) {
    ctx.beginPath()
    for (let i = -400; i <= 400; i++) {
      const x = i / 800,
        t = x * 17 + j * 0.135 + p * 10
      const a = 0.034 + 0.083 * Math.sin(x * 8 + 1) ** 2
      const y =
        h *
        (a * Math.sin(t) * Math.cos(t * 0.55 + j * 0.066) +
          0.018 * Math.sin(x * 41 + j * 0.14 - p * 13)) *
        (1 + e)
      ctx.lineTo(x * w, y)
    }
    ctx.lineWidth = w / 1700
    ctx.strokeStyle = 'rgba(255,93,27,' + (0.16 + 0.5 * (j === 0 ? 1 : 0)) + ')'
    ctx.stroke()
  }
  if (e) {
    for (let i = -240; i <= 240; i++) {
      const x = (i * w) / 480,
        amp =
          h *
          e *
          (0.014 + 0.24 * Math.exp((-i * i) / 4700)) *
          (0.5 + 0.5 * Math.sin(i * 0.16 + p * 45)) *
          Math.abs(Math.cos(i * 13))
      ctx.fillStyle = 'rgba(255,165,95,' + e * 0.8 + ')'
      ctx.fillRect(x, -amp, 1.6, 2 * amp)
      ctx.fillRect(x, Math.sin(i * 437) * h * 0.45, 2, 2)
    }
  }
  ctx.restore()
}
const shots = [
  'The object',
  'Approach',
  'Optical sensor',
  'Invisible signals',
  'Signal world',
  'The research',
]
export function Hero() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = ref.current!,
      canvas = root.querySelector('canvas.mouse') as HTMLCanvasElement,
      wave = root.querySelector('canvas.wave') as HTMLCanvasElement
    const tag = root.querySelector('.shot')!,
      caption = root.querySelector('.caption')!
    let scene: ReturnType<typeof import('./mouse').createMouse> | undefined,
      dead = false,
      trigger: ScrollTrigger | undefined
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    function draw(p: number) {
      const step = (a: number, b: number) =>
        gsap.utils.clamp(0, 1, (p - a) / (b - a))
      const idx = [0.09, 0.33, 0.54, 0.68, 0.87].filter((n) => p >= n).length
      if (tag.getAttribute('data-frame') !== String(idx)) {
        tag.setAttribute('data-frame', String(idx))
        tag.textContent = '0' + (idx + 1) + ' / 06   ' + shots[idx]
        caption.textContent = idx < 3 ? 'Optical mouse' : 'Illustration only'
      }
      root.querySelector('.heroFoot')?.toggleAttribute('inert', p > 0.125)
      root.style.setProperty('--intro', String(1 - step(0.01, 0.135)))
      root.style.setProperty('--end', String(step(0.8, 0.95)))
      root.style.setProperty('--object', String(1 - step(0.52, 0.64)))
      root.style.setProperty(
        '--waves',
        String(1 - step(0.02, 0.23) + step(0.5, 0.66) - 0.86 * step(0.8, 0.98)),
      )
      root.style.setProperty('--travel', p * 18 + '%')
      if (p < 0.645 && root.classList.contains('cinematic')) scene?.draw(p)
      if (p < 0.24 || p > 0.49) signal(wave, p)
    }
    function resize() {
      wave.width = Math.min(2200, wave.clientWidth * 1.5)
      wave.height = (wave.clientHeight * wave.width) / wave.clientWidth
      scene?.resize()
      draw(trigger?.progress || 0)
    }
    function fallback() {
      trigger?.kill()
      trigger = undefined
      scene?.dispose()
      scene = undefined
      root.classList.remove('cinematic')
      resize()
    }
    async function init() {
      if (motion.matches) {
        fallback()
        return
      }
      try {
        const mod = await import('./mouse')
        if (dead || motion.matches) return
        scene ??= mod.createMouse(canvas)
        root.classList.add('cinematic')
        trigger = ScrollTrigger.create({
          trigger: root,
          start: 'top top',
          end: 'bottom bottom',
          onUpdate: (self) => draw(self.progress),
        })
        resize()
        ScrollTrigger.refresh()
        if (location.hash && scrollY < root.offsetHeight)
          document.getElementById(location.hash.slice(1))?.scrollIntoView()
      } catch {
        fallback()
      }
    }
    resize()
    void init()
    // A hinge can appear without a change to the outer window dimensions.
    const sizes = new ResizeObserver(() => {
      resize()
      ScrollTrigger.refresh()
    })
    sizes.observe(canvas)
    sizes.observe(wave)
    motion.addEventListener('change', init)
    canvas.addEventListener('webglcontextlost', fallback)
    return () => {
      dead = true
      sizes.disconnect()
      motion.removeEventListener('change', init)
      canvas.removeEventListener('webglcontextlost', fallback)
      trigger?.kill()
      scene?.dispose()
    }
  }, [])
  return (
    <div ref={ref} className="hero" id="top">
      <div className="stage">
        <div className="opening">
          <div className="eyebrow mono">
            <i /> Signal processing & privacy research
          </div>
          <h1>
            CAN U HEAR ME<span>?</span>
          </h1>
        </div>
        <canvas className="wave" aria-hidden="true" />
        <div className="shadow" />
        <picture>
          <source
            media="(vertical-viewport-segments: 2)"
            srcSet="/mouse.webp"
          />
          <source
            media="(horizontal-viewport-segments: 2), (max-aspect-ratio: 4/5)"
            srcSet="/phone.webp"
          />
          <img className="poster" alt="Optical mouse" src="/mouse.webp" />
        </picture>
        <canvas className="mouse" aria-hidden="true" />
        <div className="rail mono">
          <span className="shot">01 / 06 The object</span>
          <span className="caption">Optical mouse</span>
        </div>
        <div className="heroFoot">
          <div>
            What if the things we cannot hear are still revealing something?
          </div>
          <a className="scroll mono" href="#research">
            <span>↓</span> Scroll to explore
          </a>
          <p>
            An experimental laboratory for signal processing, information
            leakage and privacy research.
          </p>
        </div>
        <div className="reveal" aria-hidden="true">
          <small>CUHM / Protocol 0.1</small>
          <h2>
            What survives
            <br />
            the signal?
          </h2>
        </div>
      </div>
    </div>
  )
}
export function Header() {
  useEffect(() => {
    const links = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('nav a'),
    )
    const observer = new IntersectionObserver(
      (entries) => {
        for (const item of entries) {
          const link = links.find((a) => a.hash === '#' + item.target.id)
          if (item.isIntersecting)
            link?.setAttribute('aria-current', 'location')
          else link?.removeAttribute('aria-current')
        }
      },
      { rootMargin: '-25% 0px -55%' },
    )
    links.forEach((a) => observer.observe(document.querySelector(a.hash)!))
    return () => observer.disconnect()
  }, [])
  return (
    <header>
      <a className="brand" href="#top" aria-label="Can U Hear Me home">
        <svg width="44" height="32" viewBox="0 0 44 32" aria-hidden="true">
          {[6, 14, 24, 12, 32, 22, 10, 18, 6].map((h, i) => (
            <rect key={i} x={i * 5} y={16 - h / 2} width="3" height={h} />
          ))}
        </svg>
        CUHM
      </a>
      <nav>
        {['Research', 'Playground', 'Laboratory', 'Experiments', 'About'].map(
          (n) => (
            <a key={n} href={'#' + n.toLowerCase()}>
              {n}
            </a>
          ),
        )}
      </nav>
      <span className="mono">
        <i /> Local prototype
      </span>
    </header>
  )
}
