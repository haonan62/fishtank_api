import type { SpeciesKind } from '../api/types'

// Drawn plants, shrimp and snails for the aquarium, all stand on the bottom of their picture
export function SpeciesArt({ kind, className = '' }: { kind: SpeciesKind; className?: string }) {
  if (kind === 'plant') {
    return (
      <svg viewBox="0 0 48 64" className={className} aria-hidden>
        <g fill="hsl(135 40% 38%)">
          <path d="M24 64 C20 44 8 38 6 20 C18 26 25 42 25 64 Z" />
          <path d="M24 64 C24 40 20 24 26 4 C34 22 30 44 26 64 Z" fill="hsl(130 42% 46%)" />
          <path d="M25 64 C28 46 38 40 43 26 C46 42 36 52 27 64 Z" />
        </g>
      </svg>
    )
  }
  if (kind === 'shrimp') {
    return (
      <svg viewBox="0 0 64 40" className={className} aria-hidden>
        <g stroke="hsl(8 60% 45%)" strokeWidth="1.5" fill="none" strokeLinecap="round">
          <path d="M14 18 C8 12 4 10 1 4 M14 19 C8 16 4 16 0 14" />
          <path d="M20 26 L17 37 M26 28 L24 38 M32 28 L32 38 M38 27 L40 37" />
        </g>
        <path d="M12 19 C18 9 36 8 46 17 C52 23 54 29 60 34 C50 35 44 32 40 28 C32 31 18 30 12 19 Z" fill="hsl(8 72% 56%)" />
        <path d="M28 12 C31 18 31 24 29 29 M37 13 C40 18 40 23 38 28" stroke="hsl(8 60% 42%)" strokeWidth="1.5" fill="none" opacity="0.6" />
        <circle cx="17" cy="18" r="1.8" fill="#12313a" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 56 40" className={className} aria-hidden>
      <path d="M4 38 C4 32 10 32 14 30 L44 32 C50 33 53 36 54 38 Z" fill="hsl(38 35% 62%)" />
      <path d="M8 32 L4 24 M12 31 L11 22" stroke="hsl(38 35% 50%)" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="31" cy="20" r="15" fill="hsl(30 52% 46%)" />
      <path d="M31 20 C31 16 37 17 36 22 C35 28 25 27 24 19 C24 10 38 8 42 18" stroke="hsl(30 45% 28%)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </svg>
  )
}
