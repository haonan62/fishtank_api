import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router'

import type { OtherSpecies, SpeciesKind } from '../api/types'
import { CatalogueTabs } from '../components/CatalogueTabs'
import { SpeciesCard, SpeciesPanel } from '../components/OtherSpecies'
import { EmptyState, ErrorNotice, LoadingBlock, inputClasses } from '../components/ui'
import { KIND_INFO, matchesSpecies, useOtherSpecies } from '../lib/otherSpecies'
import { usePageTitle } from '../lib/usePageTitle'

const DIFFICULTIES: OtherSpecies['difficulty'][] = ['easy', 'medium', 'hard']

// The plants, shrimp or snails of the catalogue
export function OtherCatalogue({ kind }: { kind: SpeciesKind }) {
  const info = KIND_INFO[kind]
  usePageTitle(info.title)
  const { species, byKey, error, reload } = useOtherSpecies()
  const [search, setSearch] = useState('')
  const [difficulty, setDifficulty] = useState('')
  // the open one is in the address, so it can be shared and the back button closes it
  const [searchParams, setSearchParams] = useSearchParams()
  const close = useCallback(() => setSearchParams({}), [setSearchParams])

  const ofKind = species.filter((entry) => entry.kind === kind)
  const shown = ofKind
    .filter((entry) => matchesSpecies(entry, search) && (!difficulty || entry.difficulty === difficulty))
    .sort((a, b) => a.common_name.localeCompare(b.common_name))

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <CatalogueTabs />
      <header className="mb-6">
        <h1 className="font-display text-3xl sm:text-4xl">{info.title}</h1>
        <p className="mt-2 text-muted">{info.intro} Add them to a tank to see how they do with its fish.</p>
      </header>
      {error && <ErrorNotice message={error} onRetry={reload} />}
      {!error && species.length === 0 ? (
        <LoadingBlock label={`Loading the ${info.many}…`} />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={`Search ${info.many}`}
              aria-label={`Search ${info.many}`}
              className={`${inputClasses} max-w-sm`}
            />
            <select value={difficulty} onChange={(event) => setDifficulty(event.target.value)} aria-label="Difficulty" className={`${inputClasses} max-w-44`}>
              <option value="">Any difficulty</option>
              {DIFFICULTIES.map((entry) => (
                <option key={entry} value={entry}>
                  {entry[0]!.toUpperCase() + entry.slice(1)}
                </option>
              ))}
            </select>
            <p className="text-sm text-muted" aria-live="polite">
              {shown.length} of {ofKind.length} {info.many}
            </p>
          </div>
          {shown.length === 0 && !error ? (
            <EmptyState title="Nothing matches">Try a shorter name or another difficulty.</EmptyState>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {shown.map((entry) => (
                <SpeciesCard key={entry.key} species={entry} onOpen={() => setSearchParams({ species: entry.key })} />
              ))}
            </div>
          )}
        </>
      )}
      <SpeciesPanel species={byKey.get(searchParams.get('species') ?? '') ?? null} onClose={close} />
    </div>
  )
}
