import { Fragment, useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'

import type { Fish } from '../api/types'
import { CatalogueHeader } from '../components/CatalogueTabs'
import { FishImage } from '../components/FishArt'
import { TemperamentBadge } from '../components/FishBadges'
import { FishPanel } from '../components/FishDetail'
import { EMPTY_FILTER, FishFilters, filterFish, type FishFilter } from '../components/FishFilters'
import { Button, EmptyState, ErrorNotice, LoadingBlock, filterFieldClasses } from '../components/ui'
import { useCatalogue } from '../lib/catalogue'
import { displayName, photosFirst, temperamentGroup } from '../lib/fish'
import { usePageTitle } from '../lib/usePageTitle'

const PAGE_SIZE = 48

type Sort = 'name' | 'family' | 'temperature'

const SORTERS: Record<Sort, (a: Fish, b: Fish) => number> = {
  name: (a, b) => displayName(a).localeCompare(displayName(b)),
  family: (a, b) => a.family_name.localeCompare(b.family_name) || displayName(a).localeCompare(displayName(b)),
  temperature: (a, b) => a.minimum_temperature - b.minimum_temperature || a.maximum_temperature - b.maximum_temperature,
}

const range = (low: number, high: number) => (low === high ? `${low}` : `${low}–${high}`)

export function FishCard({ fish, onOpen, wide = false }: { fish: Fish; onOpen: (fish: Fish) => void; wide?: boolean }) {
  const picture = fish.pictures[0]
  return (
    <button
      type="button"
      onClick={() => onOpen(fish)}
      className={`group flex flex-col overflow-hidden rounded-xl bg-panel text-left transition-colors hover:bg-surface-2 ${wide ? 'xl:col-span-2' : ''}`}
    >
      <FishImage fish={fish} className="h-60 w-full" />
      <div className="flex w-full flex-1 flex-col px-4 pt-3 pb-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="truncate text-lg">{displayName(fish)}</h3>
          {/* peaceful is what most are, only the others say so */}
          {temperamentGroup(fish) !== 'peaceful' && (
            <span className="mt-1">
              <TemperamentBadge fish={fish} />
            </span>
          )}
        </div>
        <p className="text-sm text-muted">
          {range(fish.minimum_temperature, fish.maximum_temperature)} °C, pH {range(fish.minimum_ph, fish.maximum_ph)}
          {fish.minimum_group_size !== null && `, groups of ${fish.minimum_group_size}+`}
        </p>
        <p className="mt-auto truncate pt-2 text-xs text-muted">{picture ? `Photo: ${picture.credit}` : fish.scientific_name}</p>
      </div>
    </button>
  )
}

export function Catalogue() {
  usePageTitle('All fish')
  const { fish, byId, loading, error, reload } = useCatalogue()
  const [filter, setFilter] = useState<FishFilter>(EMPTY_FILTER)
  const [sort, setSort] = useState<Sort>('name')
  const [shown, setShown] = useState(PAGE_SIZE)
  const [searchParams, setSearchParams] = useSearchParams()

  const results = useMemo(() => filterFish(fish, filter).sort(photosFirst(SORTERS[sort])), [fish, filter, sort])
  const withPhoto = results.filter((entry) => entry.pictures.length > 0).length
  // the open fish is in the address, so it can be shared and the back button closes it
  const openId = Number(searchParams.get('fish'))
  const openFish = openId ? (byId.get(openId) ?? null) : null
  const open = (entry: Fish) => setSearchParams({ fish: String(entry.id) })
  const close = useCallback(() => setSearchParams({}), [setSearchParams])

  const changeFilter = (next: FishFilter) => {
    setFilter(next)
    setShown(PAGE_SIZE)
  }

  return (
    <div className="mx-auto max-w-[90rem] px-4 pt-3 pb-8 sm:px-8 md:pt-8">
      <CatalogueHeader
        title="Fish"
        intro="The water each fish needs, and who it gets along with."
        search={filter.search}
        onSearch={(search) => changeFilter({ ...filter, search })}
        searchLabel={fish.length ? `Search ${fish.length.toLocaleString()} fish` : 'Search fish'}
      />
      <FishFilters fish={fish} filter={filter} onChange={changeFilter} />

      <section aria-label="Results" className="mt-6">
        {error && <ErrorNotice message={error} onRetry={reload} />}
        {loading && !fish.length ? (
          <LoadingBlock label="Loading the catalogue…" />
        ) : (
          <>
            <div className="mb-4 flex items-center justify-between gap-4">
              <p className="text-sm text-muted" aria-live="polite">
                {results.length.toLocaleString()} fish
              </p>
              <label className="flex items-center gap-2 text-sm whitespace-nowrap text-muted">
                Sort by
                <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} className={`${filterFieldClasses} w-auto`}>
                  <option value="name">Name</option>
                  <option value="family">Family</option>
                  <option value="temperature">Temperature</option>
                </select>
              </label>
            </div>
            {results.length === 0 ? (
              <EmptyState title="No fish match" action={<Button variant="secondary" onClick={() => changeFilter(EMPTY_FILTER)}>Clear filters</Button>}>
                Try a shorter name or fewer filters.
              </EmptyState>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {results.slice(0, shown).map((entry, index) => (
                  <Fragment key={entry.id}>
                    {/* says why the order starts again here */}
                    {index === withPhoto && (
                      <h2 className={`col-span-full font-display text-xl ${index > 0 ? 'mt-6' : ''}`}>
                        No photo yet <span className="font-sans text-sm text-muted">{(results.length - withPhoto).toLocaleString()} fish</span>
                      </h2>
                    )}
                    {/* a wide photo at the start of one row and the end of the next */}
                    <FishCard fish={entry} onOpen={open} wide={index < withPhoto && (index % 6 === 0 || index % 6 === 5)} />
                  </Fragment>
                ))}
              </div>
            )}
            {shown < results.length && (
              <div className="mt-8 flex justify-center">
                <Button variant="secondary" onClick={() => setShown(shown + PAGE_SIZE)}>
                  Show more ({(results.length - shown).toLocaleString()} left)
                </Button>
              </div>
            )}
          </>
        )}
      </section>

      <FishPanel fish={openFish} onClose={close} />
    </div>
  )
}
