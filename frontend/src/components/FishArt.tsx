import { useId } from 'react'

import type { Fish } from '../api/types'
import { displayName, familyHue, tankLevel, type TankLevel } from '../lib/fish'

// Every fish gets a drawn likeness, for tanks and where it has no photo: the body follows where it swims
// (slender at the top, round in the middle, flat at the bottom), the colour follows its family
const SHAPES: Record<TankLevel, { body: string; dorsal: string; anal: string; gill: string; eye: [number, number] }> = {
  top: {
    body: 'M5 31 C13 23 31 20 48 24 C60 27 66 30 73 31.5 L73 34 C66 35.5 60 38.5 48 41 C31 44.5 13 40 5 31 Z',
    dorsal: 'M43 24 C47 15 55 11.5 63 12.5 C59.5 17 59.5 22 62 28 Z',
    anal: 'M40 41 C45 49 54 52.5 62 51.5 C58.5 47 58.5 42 61 37 Z',
    gill: 'M23 25 C26.5 29 26.5 35 23 39.5',
    eye: [14, 30],
  },
  middle: {
    body: 'M6 33 C12 20 27 12.5 43 15 C57 17 65 26 73 31 L73 34.5 C65 39.5 57 48.5 43 50.5 C27 53 12 46 6 33 Z',
    dorsal: 'M28 17 C34 7 48 3.5 59 7.5 C55.5 12 56 18 61 25 Z',
    anal: 'M39 50 C46 58.5 54 61 62 59.5 C58.5 54 58.5 47 62 40 Z',
    gill: 'M25 22 C30 28 30 38 25 44',
    eye: [16, 29.5],
  },
  bottom: {
    body: 'M5 38 C9 28 22 20.5 38 22.5 C54 24.5 64 30 73 32 L73 35 C62 39.5 48 42.5 32 42.5 C18 42.5 8 42.5 5 38 Z',
    dorsal: 'M27 22.5 C30 12 37 7.5 45 7.5 C43 13 45 19 51 25 Z',
    anal: 'M44 42 C48 48 54 50.5 60 49.5 C58 46 58 42 60 38 Z',
    gill: 'M23 26.5 C27 31 27 36.5 23.5 41',
    eye: [14.5, 31.5],
  },
}

// the catfish and loaches, other fish that live at the bottom have no whiskers
const WHISKERED = new Set([
  'Akysidae', 'Ariidae', 'Aspredinidae', 'Auchenipteridae', 'Bagridae', 'Botiidae', 'Callichthyidae', 'Clariidae', 'Cobitidae',
  'Doradidae', 'Erethistidae', 'Heptapteridae', 'Heteropneustidae', 'Ictaluridae', 'Loricariidae', 'Mochokidae', 'Nemacheilidae',
  'Pimelodidae', 'Plotosidae', 'Pseudopimelodidae', 'Schilbeidae', 'Siluridae', 'Sisoridae',
])

export function FishArt({ fish, className = '' }: { fish: Pick<Fish, 'family_name' | 'fishtank_position'>; className?: string }) {
  const id = useId()
  const hue = familyHue(fish.family_name)
  const level = tankLevel(fish)
  const { body, dorsal, anal, gill, eye } = SHAPES[level]
  const fin = `hsl(${hue} 30% 48%)`
  const line = `hsl(${hue} 34% 30%)`
  return (
    <svg viewBox="0 0 96 64" className={className} aria-hidden>
      <defs>
        {/* dark back and pale belly, as most fish have */}
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={`hsl(${hue} 32% 42%)`} />
          <stop offset="0.45" stopColor={`hsl(${hue} 36% 62%)`} />
          <stop offset="1" stopColor={`hsl(${hue} 44% 88%)`} />
        </linearGradient>
        <linearGradient id={`${id}-tail`}>
          <stop offset="0" stopColor={fin} />
          <stop offset="1" stopColor={fin} stopOpacity="0.45" />
        </linearGradient>
      </defs>
      <path d="M70 33 C77 28 84 19.5 92.5 16 C88.5 23 87 28 87 33 C87 38 88.5 43 92.5 50 C84 46.5 77 38 70 33 Z" fill={`url(#${id}-tail)`} />
      <g stroke={line} strokeWidth="0.6" strokeLinecap="round" opacity="0.35" fill="none">
        <path d="M76 32 C80 29 84 25 87.5 21.5 M77 33 H86 M76 34 C80 37 84 41 87.5 44.5" />
      </g>
      <path d={dorsal} fill={fin} opacity="0.75" />
      <path d={anal} fill={fin} opacity="0.6" />
      <path d={body} fill={`url(#${id}-body)`} />
      <path d={gill} stroke={line} strokeWidth="0.9" strokeLinecap="round" fill="none" opacity="0.4" />
      <path d="M31 33 C44 31.5 58 32 70 33" stroke="white" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity="0.4" />
      <path d="M30 36 C36 34.5 42 37 44 42 C38 43.5 32 41.5 30 36 Z" fill={fin} opacity="0.7" />
      {level === 'bottom' && WHISKERED.has(fish.family_name) && (
        <path d="M7 40 C4 42.5 3 45.5 1.5 47.5 M10 41.5 C8.5 44.5 8.5 47 7.5 50" stroke={line} strokeWidth="0.9" strokeLinecap="round" fill="none" opacity="0.7" />
      )}
      <circle cx={eye[0]} cy={eye[1]} r="3" fill="hsl(45 40% 94%)" />
      <circle cx={eye[0] - 0.3} cy={eye[1]} r="1.9" fill="#12242b" />
      <circle cx={eye[0] - 0.9} cy={eye[1] - 0.7} r="0.6" fill="white" />
    </svg>
  )
}

// The fish's first photo with its credit when it has one, its drawn likeness otherwise
export function FishImage({ fish, className = '' }: { fish: Fish; className?: string }) {
  const picture = fish.pictures[0]
  return (
    <div className={`photo ${className}`}>
      {picture ? (
        <img src={picture.url} alt={`${displayName(fish)}, ${picture.credit}`} loading="lazy" className="size-full object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center p-[12%]">
          <FishArt fish={fish} className="w-full max-w-40" />
        </div>
      )}
    </div>
  )
}
