import { useCallback, useEffect, useMemo, useState } from 'react'

import { api } from '../api/client'
import type { OtherSpecies, SpeciesKind } from '../api/types'

export const SPECIES_KINDS: SpeciesKind[] = ['plant', 'shrimp', 'snail']

// path is where the catalogue lists them, many is what several of them are called
export const KIND_INFO: Record<SpeciesKind, { path: string; title: string; many: string; intro: string }> = {
  plant: {
    path: '/plants',
    title: 'Aquarium plants',
    many: 'plants',
    intro: 'Popular plants, from ones that grow anywhere to ones that want a lot of light.',
  },
  shrimp: {
    path: '/shrimp',
    title: 'Aquarium shrimp',
    many: 'shrimp',
    intro: 'Small cleaners that need stable water, and neighbours that do not eat them.',
  },
  snail: {
    path: '/snails',
    title: 'Aquarium snails',
    many: 'snails',
    intro: 'They graze algae and leftovers. Most need water that is not too soft or acid for their shells.',
  },
}

export function matchesSpecies(species: OtherSpecies, search: string) {
  const query = search.trim().toLowerCase()
  return `${species.common_name} ${species.scientific_name} ${species.family_name}`.toLowerCase().includes(query)
}

// "2 plants, 10 shrimp", in the order of the kinds
export function countKinds(entries: { kind: SpeciesKind; count: number }[]) {
  return SPECIES_KINDS.flatMap((kind) => {
    const total = entries.filter((entry) => entry.kind === kind).reduce((sum, entry) => sum + entry.count, 0)
    if (!total) return []
    return [`${total} ${total === 1 ? kind : KIND_INFO[kind].many}`]
  }).join(', ')
}

// the list is the same for everyone and short, it is loaded once and only by the pages that show it
let loading: Promise<OtherSpecies[]> | null = null

export function useOtherSpecies() {
  const [species, setSpecies] = useState<OtherSpecies[]>([])
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setError(null)
    loading ??= api.listSpecies()
    loading.then(setSpecies).catch((reason: Error) => {
      // the next page to need it asks again
      loading = null
      setError(reason.message)
    })
  }, [])
  useEffect(load, [load])

  const byKey = useMemo(() => new Map(species.map((entry) => [entry.key, entry])), [species])
  return { species, byKey, error, reload: load }
}
