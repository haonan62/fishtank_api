import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import type { Fish, OtherSpecies } from '../api/types'
import { displayName, tankLevel, type TankLevel } from '../lib/fish'
import { FishArt } from './FishArt'
import { SpeciesArt } from './SpeciesArt'

export interface AquariumEntry {
  fish: Fish
  count: number
}

export interface AquariumSpecies {
  species: OtherSpecies
  count: number
}

// where each level swims, as a share of the water's height
const LEVEL_BANDS: Record<TankLevel, [number, number]> = {
  top: [0.08, 0.3],
  middle: [0.34, 0.58],
  bottom: [0.62, 0.8],
}
// a tank of hundreds of fish would be a blur, a few of each species give the picture
const MAX_DRAWN_PER_SPECIES = 4

// plants, shrimp and snails stand on the sand, more would not leave the fish in view
const MAX_SPECIES_DRAWN = 18
// share of the tank's width
const SPECIES_WIDTHS = { plant: 0.07, shrimp: 0.045, snail: 0.035 }

// a stable pseudo random number per fish, so the fish keep their place when the tank changes
function seeded(seed: number) {
  const value = Math.sin(seed * 9301 + 49297) * 233280
  return value - Math.floor(value)
}

const BUBBLES = [
  { left: 14.5, size: 7, delay: 0, duration: 7 },
  { left: 15.6, size: 4, delay: 0.9, duration: 8 },
  { left: 81, size: 6, delay: 2.6, duration: 8 },
  { left: 82.2, size: 9, delay: 4.1, duration: 7 },
  { left: 82.8, size: 4, delay: 4.8, duration: 9 },
]

// a leaf of grass from the sand up to a point: where it stands, how tall, how far it leans, how wide
type Blade = [x: number, height: number, lean: number, width: number]
const TALL_GRASS: Blade[] = [[30, 118, -12, 7], [38, 96, 10, 6], [46, 140, 6, 8], [54, 84, -8, 6], [62, 110, 16, 7], [70, 62, 12, 5]]
const SHORT_GRASS: Blade[] = [[32, 70, -14, 6], [41, 104, -6, 7], [50, 82, 8, 6], [59, 58, 14, 5]]

function Grass({ blades, className }: { blades: Blade[]; className: string }) {
  return (
    <svg className={`pointer-events-none absolute text-plant ${className}`} viewBox="0 0 100 150" aria-hidden>
      {blades.map(([x, height, lean, width], index) => {
        const tip = 150 - height
        const middle = 150 - height * 0.5
        return (
          <path
            key={x}
            className="animate-sway"
            style={{ transformOrigin: `${x}px 150px`, '--sway-delay': `${-index * 1.1}s` } as CSSProperties}
            d={`M${x - width / 2} 150 C${x - width / 2 - lean * 0.5} ${middle} ${x + lean - width} ${middle} ${x + lean} ${tip} C${x + lean + width * 0.4} ${middle} ${x + width / 2 - lean * 0.3} ${middle} ${x + width / 2} 150 Z`}
            fill="currentColor"
            opacity={index % 2 ? 0.55 : 0.85}
          />
        )
      })}
    </svg>
  )
}

export function SandBed({ className }: { className: string }) {
  return (
    <svg className={`absolute inset-x-0 bottom-0 w-full text-sand ${className}`} viewBox="0 0 100 13" preserveAspectRatio="none" aria-hidden>
      <path d="M0 3 C14 0 30 1 46 4 C64 7 82 5 100 1.5 V13 H0 Z" fill="currentColor" />
    </svg>
  )
}

// light from above, grass and a bed of sand, the same in every tank
// what is far away shows between the back of the bed and the grass
function Scenery({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="light-rays pointer-events-none absolute inset-0" />
      <div className="absolute inset-x-0 top-0 h-px bg-white/60 dark:bg-white/10" />
      <svg className="absolute inset-x-0 bottom-0 h-[18%] w-full text-sand-deep opacity-60" viewBox="0 0 100 18" preserveAspectRatio="none" aria-hidden>
        <path d="M0 8 C18 1 34 3 52 7 C70 11 84 6 100 2 V18 H0 Z" fill="currentColor" />
      </svg>
      {children}
      <Grass blades={TALL_GRASS} className="bottom-[8%] left-[4%] h-[52%]" />
      <Grass blades={SHORT_GRASS} className="right-[5%] bottom-[8%] h-[44%]" />
      <SandBed className="h-[13%]" />
    </>
  )
}

// spreads the fish of one species evenly from a random start, chance alone would bunch them up
const spread = (start: number, index: number, step: number) => (start + index * step) % 1

export function Aquarium({
  entries,
  others = [],
  className = '',
  decorative = false,
  overlay,
}: {
  entries: AquariumEntry[]
  others?: AquariumSpecies[]
  className?: string
  decorative?: boolean
  overlay?: ReactNode
}) {
  const water = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)

  useEffect(() => {
    if (!water.current) return
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width))
    observer.observe(water.current)
    return () => observer.disconnect()
  }, [])

  const drawn = entries.flatMap(({ fish, count }) =>
    Array.from({ length: Math.min(count, MAX_DRAWN_PER_SPECIES) }, (_, index) => ({
      fish,
      index,
      // some swim further back, smaller and fainter
      isFar: seeded(fish.id * 7 + index + 5) < 0.35,
    })),
  )
  const near = drawn.filter((entry) => !entry.isFar)
  const far = drawn.filter((entry) => entry.isFar)
  const standing = others
    .flatMap(({ species, count }, position) =>
      Array.from({ length: Math.min(count, MAX_DRAWN_PER_SPECIES) }, (_, index) => ({ species, index, seed: (position + 1) * 31 + index * 13 })),
    )
    // one of each before the second of any
    .sort((a, b) => a.index - b.index)
    .slice(0, MAX_SPECIES_DRAWN)
  const named = [
    ...entries.map((entry) => `${entry.count} ${displayName(entry.fish)}`),
    ...others.map((entry) => `${entry.count} ${entry.species.common_name}`),
  ]
  const fishWidth = Math.max(44, Math.min(72, width / 9))

  const swimmer = ({ fish, index, isFar }: (typeof drawn)[number]) => {
    const seed = fish.id * 7 + index
    const [top, bottom] = LEVEL_BANDS[tankLevel(fish)]
    const size = isFar ? fishWidth * 0.76 : fishWidth
    const distance = Math.max(80, width * (0.25 + seeded(seed + 1) * 0.35))
    const left = spread(seeded(fish.id * 7 + 2), index, 0.618) * Math.max(0, width - distance - size)
    const style = {
      top: `${(top + spread(seeded(fish.id * 7), index, 0.382) * (bottom - top)) * 100}%`,
      left,
      width: size,
      opacity: isFar ? 0.7 : 1,
      '--swim-distance': `${distance}px`,
      '--swim-duration': `${10 + seeded(seed + 3) * 10}s`,
      '--swim-delay': `${-seeded(seed + 4) * 12}s`,
    } as CSSProperties
    return (
      <div key={`${fish.id}-${index}`} className="animate-swim absolute" style={style} title={decorative ? undefined : displayName(fish)}>
        {/* the drawing looks left, swimming starts to the right */}
        <div className="animate-bob -scale-x-100">
          <FishArt fish={fish} className="w-full" />
        </div>
      </div>
    )
  }

  return (
    <div
      ref={water}
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={
        decorative
          ? undefined
          : named.length
            ? `A tank with ${named.join(', ')}`
            : 'An empty tank'
      }
      className={`relative overflow-hidden rounded-2xl ${className}`}
      style={{ background: 'linear-gradient(180deg, var(--color-water-top) 0%, var(--color-water-bottom) 100%)' }}
    >
      <Scenery>{far.map(swimmer)}</Scenery>
      {standing.map(({ species, index, seed }) => {
        const floating = species.position === 'floating'
        const size = Math.max(species.kind === 'plant' ? 34 : 22, width * SPECIES_WIDTHS[species.kind])
        const style: CSSProperties = {
          left: `${4 + seeded(seed) * 86}%`,
          width: size,
          // a floating plant hangs its leaves from the surface
          ...(floating ? { top: -size / 3 } : { bottom: `${3 + seeded(seed + 1) * 7}%` }),
          transform: floating ? 'scaleY(-0.5)' : seeded(seed + 2) > 0.5 ? 'scaleX(-1)' : undefined,
        }
        return (
          <div key={`${species.key}-${index}`} className="absolute" style={style} title={species.common_name}>
            <SpeciesArt kind={species.kind} className="block w-full" />
          </div>
        )
      })}
      {BUBBLES.map(({ left, size, delay, duration }) => (
        <span
          key={left}
          className="animate-bubble absolute bottom-[12%] rounded-full border border-white/60 bg-white/15"
          style={{ left: `${left}%`, width: size, height: size, '--bubble-delay': `${delay}s`, '--bubble-duration': `${duration}s` } as CSSProperties}
        />
      ))}

      {near.map(swimmer)}
      {overlay}
    </div>
  )
}
