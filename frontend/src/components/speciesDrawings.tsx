import type { ReactNode } from 'react'

// Drawings of a species of its own, by scientific name, all look left on the same 96 x 64 canvas as the general one.
// A species not listed here gets the general drawing in the colour of its family, see FishArt
export const SPECIES_DRAWINGS: Record<string, ReactNode> = {
  'Danio rerio': (
    <>
      <path d="M70 32 L92 22 L86 32 L92 42 Z" fill="#5f7184" />
      <path d="M40 27 L54 19 L56 28 Z" fill="#5f7184" />
      <path d="M4 33 C18 22 42 22 72 32 C46 43 18 43 4 33 Z" fill="#e2cf8f" />
      <path d="M15 29 C34 26 52 28 74 31.5 M13 33 C34 31.5 54 32 76 32.5 M17 37 C34 37 52 36 72 33.5" stroke="#2d4a78" strokeWidth="2.2" fill="none" />
      <circle cx="12" cy="31" r="2.4" fill="#fff" />
      <circle cx="11.7" cy="31" r="1.5" fill="#111" />
    </>
  ),
  'Corydoras adolfoi': (
    <>
      <path d="M66 34 L88 24 L83 35 L88 46 Z" fill="#c9b594" />
      <path d="M34 22 L43 9 L52 25 Z" fill="#2b2622" />
      <path d="M5 40 C12 22 34 17 52 25 L70 33 L68 38 C46 46 20 47 5 40 Z" fill="#e3d3b4" />
      <path d="M14 27 C20 21 28 19.5 34 20 C32 24 25 27 20 27 Z" fill="#d98338" />
      <path d="M34 20 C48 20 60 27 70 33 C58 30 44 27 33 24.5 Z" fill="#2b2622" />
      <path d="M13 28 L20 26 L19 40 L13 39 Z" fill="#2b2622" />
      <path d="M5 40 C3 43 3 45 4 47 M8 41 C7 44 7 46 8 48" stroke="#a8926d" strokeWidth="1.3" fill="none" />
      <circle cx="16.5" cy="32" r="2.2" fill="#fff" />
      <circle cx="16.2" cy="32" r="1.3" fill="#111" />
    </>
  ),
  'Mikrogeophagus ramirezi': (
    <>
      <path d="M66 32 C76 20 86 20 90 17 C87 28 87 38 90 47 C84 44 74 42 66 32 Z" fill="#d98a4a" />
      <path d="M24 17 C30 5 48 5 66 20 L60 27 Z" fill="#cf7d3f" />
      <path d="M34 45 L46 58 L54 43 Z" fill="#cf7d3f" />
      <path d="M6 33 C14 14 44 9 70 31 C46 54 16 52 6 33 Z" fill="#8fa9cf" />
      <path d="M6 33 C10 23 18 18 27 16 C31 27 31 39 26 48 C16 46 10 41 6 33 Z" fill="#e5b840" />
      <path d="M17 20 L22 18 L20 45 L15 43 Z" fill="#33302b" />
      <circle cx="41" cy="26" r="5" fill="#2c3a55" />
      <circle cx="18" cy="29" r="3.3" fill="#c8372d" />
      <circle cx="18" cy="29" r="1.7" fill="#111" />
    </>
  ),
  'Trichogaster leeri': (
    <>
      <path d="M68 32 C78 22 86 21 91 19 C87 28 87 37 91 46 C84 44 76 42 68 32 Z" fill="#a78c68" />
      <path d="M42 19 C50 8 60 10 64 24 Z" fill="#a78c68" />
      <path d="M20 42 C34 58 56 58 70 34 Z" fill="#c07a44" />
      <path d="M5 31 C15 16 44 13 72 32 C46 49 16 48 5 31 Z" fill="#c8b594" />
      <path d="M5 31 C10 41 18 45 28 45.5 C24 38 14 33 5 31 Z" fill="#df7a35" />
      <path d="M8 30 C30 27 50 30 71 32" stroke="#352a22" strokeWidth="2.2" fill="none" />
      <path
        d="M28 23 h.1 M36 21 h.1 M44 23 h.1 M52 25 h.1 M32 35 h.1 M40 37 h.1 M48 37 h.1 M56 34 h.1 M38 42 h.1 M46 42 h.1"
        stroke="#f7efe0"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path d="M20 42 C22 50 26 56 32 60" stroke="#df7a35" strokeWidth="1.3" fill="none" />
      <circle cx="14" cy="28" r="2.6" fill="#e8b23e" />
      <circle cx="14" cy="28" r="1.5" fill="#111" />
    </>
  ),
}
