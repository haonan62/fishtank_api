import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

import { formatValue, niceTicks, type MeasureInfo, type Point } from '../lib/diary'
import type { Range } from '../lib/fish'

const HEIGHT = 240
const MARGIN = { top: 16, right: 16, bottom: 28, left: 44 }
const DAY = 24 * 3600 * 1000

const shortDate = (time: number) => new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const fullDate = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// One measure over time, with the range that is good for the fish shaded behind it
// The diary's list below the chart holds the same values as text
export function WaterChart({ measure, points, good }: { measure: MeasureInfo; points: Point[]; good: Range | null }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)
  const clip = useId()

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => setActive(null), [points])

  const values = points.map((point) => point.value)
  const ticks = niceTicks(Math.min(...values, good?.min ?? Infinity), Math.max(...values, good?.max ?? -Infinity))
  const low = ticks[0]!
  const high = ticks[ticks.length - 1]!
  // tests on one day still get some width around them
  const first = points[0]!.time
  const last = points[points.length - 1]!.time
  const padding = last - first < DAY ? (DAY - (last - first)) / 2 : 0
  const start = first - padding
  const end = last + padding

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right)
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const x = (time: number) => MARGIN.left + ((time - start) / (end - start)) * plotWidth
  const y = (value: number) => MARGIN.top + (1 - (value - low) / (high - low)) * plotHeight
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(point.time)},${y(point.value)}`).join('')
  // the last few points of a long diary sit too close for a dot each
  const dots = points.length * 12 < plotWidth
  const dateCount = Math.max(1, Math.min(4, Math.floor(plotWidth / 90), Math.round((last - first) / DAY)))
  const dates = padding ? [(start + end) / 2] : Array.from({ length: dateCount + 1 }, (_, index) => start + ((end - start) * index) / dateCount)

  const onMove = (event: PointerEvent) => {
    const at = event.clientX - box.current!.getBoundingClientRect().left
    let nearest = 0
    points.forEach((point, index) => {
      if (Math.abs(x(point.time) - at) < Math.abs(x(points[nearest]!.time) - at)) nearest = index
    })
    setActive(nearest)
  }
  const onKey = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    if (!step) return
    event.preventDefault()
    setActive((current) => Math.min(points.length - 1, Math.max(0, (current ?? points.length) + step)))
  }

  const shown = active === null ? undefined : points[active]
  const latest = points[points.length - 1]!
  return (
    <div
      ref={box}
      className="relative rounded-lg"
      style={{ height: HEIGHT }}
      tabIndex={0}
      role="group"
      aria-label={`${measure.label} over time, ${points.length} ${points.length === 1 ? 'test' : 'tests'}, latest ${formatValue(measure, latest.value)}. Use the left and right arrow keys to read each test.`}
      onPointerMove={onMove}
      onPointerDown={onMove}
      onPointerLeave={() => setActive(null)}
      onKeyDown={onKey}
      onBlur={() => setActive(null)}
    >
      {width > 0 && (
        <svg width={width} height={HEIGHT} aria-hidden className="block text-xs">
          <clipPath id={clip}>
            <rect x={MARGIN.left} y={MARGIN.top} width={plotWidth} height={plotHeight} />
          </clipPath>
          {good && (
            <rect
              clipPath={`url(#${clip})`}
              x={MARGIN.left}
              width={plotWidth}
              y={y(good.max)}
              height={Math.max(2, y(good.min) - y(good.max))}
              className="fill-ok-soft"
            />
          )}
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} className="stroke-line" />
              <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted tabular-nums">
                {tick}
              </text>
            </g>
          ))}
          {dates.map((time, index) => (
            <text
              key={time}
              x={x(time)}
              y={HEIGHT - 8}
              textAnchor={dates.length === 1 ? 'middle' : index === 0 ? 'start' : index === dates.length - 1 ? 'end' : 'middle'}
              className="fill-muted"
            >
              {shortDate(time)}
            </text>
          ))}
          {shown && <line x1={x(shown.time)} x2={x(shown.time)} y1={MARGIN.top} y2={HEIGHT - MARGIN.bottom} className="stroke-muted" />}
          <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-brand" />
          {points.map(
            (point, index) =>
              (dots || index === active || index === points.length - 1) && (
                <circle
                  key={index}
                  cx={x(point.time)}
                  cy={y(point.value)}
                  r={index === active ? 6 : 4}
                  strokeWidth={2}
                  className="fill-brand stroke-surface"
                />
              ),
          )}
        </svg>
      )}
      {shown && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg border border-line bg-surface px-3 py-2 text-sm whitespace-nowrap shadow-[var(--shadow-pop)]"
          style={x(shown.time) > width / 2 ? { right: width - x(shown.time) + 12 } : { left: x(shown.time) + 12 }}
        >
          <strong className="font-medium">{formatValue(measure, shown.value)}</strong>
          <span className="block text-xs text-muted">{fullDate(shown.time)}</span>
        </div>
      )}
      <span className="sr-only" aria-live="polite">
        {shown && `${formatValue(measure, shown.value)}, ${fullDate(shown.time)}`}
      </span>
    </div>
  )
}
