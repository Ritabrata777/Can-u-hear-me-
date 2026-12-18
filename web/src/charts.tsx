import { useEffect, useRef, useState } from 'react'

export function Trace({
  rows,
  unit,
  loss = false,
}: {
  rows: number[][]
  unit: string
  loss?: boolean
}) {
  const [at, select] = useState<number | null>(null)
  function inspect(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const fraction = (e.clientX - rect.left) / rect.width
    select(Math.round(Math.max(0, Math.min(1, fraction)) * (rows.length - 1)))
  }
  const ys = rows.flatMap((r) => r.slice(1)),
    lo = Math.min(...ys),
    hi = Math.max(...ys)
  const y = (n: number) => 100 - ((n - lo) / (hi - lo || 1)) * 100
  const x = (i: number) => (i / (rows.length - 1)) * 1000
  const label = unit.split(' ')[0],
    row = at === null ? null : rows[at]
  const fmt = (n: number) => Number(n.toPrecision(6))
  return (
    <figure className="trace">
      <div className="plot">
        <div className="axis">
          {[hi, (hi + lo) / 2, lo].map((v, i) => (
            <span key={i}>{Number(v.toPrecision(3))}</span>
          ))}
        </div>
        <div
          className="scope"
          role="slider"
          tabIndex={0}
          aria-label={unit}
          aria-valuemin={0}
          aria-valuemax={rows.length - 1}
          aria-valuenow={at ?? 0}
          aria-valuetext={(row ?? rows[0]).join(', ')}
          onFocus={() => select((v) => v ?? 0)}
          onBlur={() => select(null)}
          onKeyDown={(e) => {
            if (['ArrowLeft', 'ArrowRight', 'End', 'Home'].includes(e.key)) {
              e.preventDefault()
              select(
                e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? rows.length - 1
                    : Math.min(
                        rows.length - 1,
                        Math.max(
                          0,
                          (at ?? 0) + (e.key === 'ArrowRight' ? 1 : -1),
                        ),
                      ),
              )
            }
          }}
          onPointerDown={inspect}
          onPointerMove={inspect}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') select(null)
          }}
          onPointerCancel={() => select(null)}
        >
          <svg
            width="100%"
            height="100%"
            viewBox="0 0 1000 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {(loss ? [1] : [1, 2]).map((k) => (
              <polyline
                key={k}
                vectorEffect="non-scaling-stroke"
                strokeWidth={k === 1 && !loss ? 1 : 1.7}
                stroke={k === 1 && !loss ? '#aeafb1' : '#ff702e'}
                fill="none"
                points={rows.map((r, i) => x(i) + ',' + y(r[k])).join(' ')}
              />
            ))}
          </svg>
          {loss &&
            rows.map((r, i) => (
              <i
                key={i}
                style={{ left: x(i) / 10 + '%', top: y(r[1]) + '%' }}
              />
            ))}
          {row && (
            <div className="cursor" style={{ left: x(at!) / 10 + '%' }}>
              <output
                style={at! >= rows.length / 2 ? { right: 4 } : { left: 4 }}
              >
                {label} {fmt(row[0])}
                <br />
                {loss ? 'Loss' : 'In'} {fmt(row[1])}
                {!loss && (
                  <>
                    <br />
                    Out {fmt(row[2])}
                  </>
                )}
              </output>
            </div>
          )}
        </div>
      </div>
      <div className="ticks">
        {Array.from({ length: loss ? 3 : 5 }, (_, i) => (
          <span key={i}>
            {Number(
              rows[
                Math.round((i * (rows.length - 1)) / (loss ? 2 : 4))
              ][0].toFixed(1),
            )}
          </span>
        ))}
      </div>
      <small>
        {unit}
        {loss ? ' · log scale' : ''}
      </small>
    </figure>
  )
}
export function Heatmap({
  grid,
  fs,
  end,
}: {
  grid: number[][]
  fs: number
  end: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    grid.forEach((row, y) =>
      row.forEach((db, x) => {
        const v = Math.min(1, Math.max(0, (db + 100) / 100))
        ctx.fillStyle =
          'rgb(' +
          [
            12 + 243 * Math.min(1, v * 1.6),
            12 + 225 * v * v,
            16 + 176 * v ** 4,
          ].join(',') +
          ')'
        ctx.fillRect(x, grid.length - 1 - y, 1, 1)
      }),
    )
  }, [grid])
  return (
    <figure>
      <small>{fs / 2} Hz</small>
      <canvas
        className="heat"
        ref={ref}
        width={grid[0].length}
        height={grid.length}
        aria-label="Filtered STFT power over time"
      />
      <div className="ticks">
        <span>0 Hz</span>
        <span>
          −100 dB <em /> 0 dB
        </span>
        <span>{end.toFixed(3)} s</span>
      </div>
    </figure>
  )
}
