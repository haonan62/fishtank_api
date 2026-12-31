import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router'

import type { OtherSpecies, SpeciesKind } from '../api/types'
import { CatalogueTabs } from '../components/CatalogueTabs'
import { SearchBox } from '../components/FishFilters'
import { SpeciesCard, SpeciesPanel } from '../components/OtherSpecies'
import { EmptyState, ErrorNotice, LoadingBlock, filterClasses } from '../components/ui'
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
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <CatalogueTabs />
      <header className="mb-6">
        <h1 className="font-display text-4xl sm:text-5xl">{info.title}</h1>
        <p className="mt-3 max-w-2xl text-muted">{info.intro} Add them to a tank to see how they do with its fish.</p>
      </header>
      {error && <ErrorNotice message={error} onRetry={reload} />}
      {!error && species.length === 0 ? (
        <LoadingBlock label={`Loading the ${info.many}…`} />
      ) : (
        <>
          <div className="mb-8 flex flex-wrap items-center gap-3">
            <SearchBox value={search} onChange={setSearch} placeholder={`Search ${info.many}`} className="w-full sm:w-72" />
            <select value={difficulty} onChange={(event) => setDifficulty(event.target.value)} aria-label="Difficulty" className={filterClasses}>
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
            <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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
