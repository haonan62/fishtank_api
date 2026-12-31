import { Fragment, useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'

import type { Fish } from '../api/types'
import { CatalogueTabs } from '../components/CatalogueTabs'
import { FishImage } from '../components/FishArt'
import { TemperamentBadge } from '../components/FishBadges'
import { FishPanel } from '../components/FishDetail'
import { EMPTY_FILTER, FishFilters, filterFish, type FishFilter } from '../components/FishFilters'
import { Button, EmptyState, ErrorNotice, LoadingBlock, filterClasses } from '../components/ui'
import { useCatalogue } from '../lib/catalogue'
import { displayName, photosFirst } from '../lib/fish'
import { usePageTitle } from '../lib/usePageTitle'

const PAGE_SIZE = 48

type Sort = 'name' | 'family' | 'temperature'

const SORTERS: Record<Sort, (a: Fish, b: Fish) => number> = {
  name: (a, b) => displayName(a).localeCompare(displayName(b)),
  family: (a, b) => a.family_name.localeCompare(b.family_name) || displayName(a).localeCompare(displayName(b)),
  temperature: (a, b) => a.minimum_temperature - b.minimum_temperature || a.maximum_temperature - b.maximum_temperature,
}

const range = (low: number, high: number) => (low === high ? `${low}` : `${low}–${high}`)

export function FishCard({ fish, onOpen }: { fish: Fish; onOpen: (fish: Fish) => void }) {
  return (
    <button type="button" onClick={() => onOpen(fish)} className="group flex min-w-0 flex-col text-left">
      <FishImage fish={fish} className="aspect-[4/3] w-full rounded-xl" />
      <span className="mt-3.5 flex w-full items-center justify-between gap-2">
        <span className="truncate font-medium transition-colors group-hover:text-brand">{displayName(fish)}</span>
        <TemperamentBadge fish={fish} quiet />
      </span>
      {/* a fish without a common name shows its scientific one above */}
      <span className={`w-full truncate leading-6 text-muted ${fish.common_name ? 'scientific text-[0.95rem]' : 'text-sm'}`}>
        {fish.common_name ? fish.scientific_name : fish.family_name}
      </span>
      <span className="mt-1 text-sm text-muted tabular-nums">
        {range(fish.minimum_temperature, fish.maximum_temperature)} °C · pH {range(fish.minimum_ph, fish.maximum_ph)}
      </span>
      {fish.pictures[0] && <span className="mt-1 w-full truncate text-[0.6875rem] text-muted">Photo: {fish.pictures[0].credit}</span>}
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
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <CatalogueTabs />
      <header className="mb-8">
        <h1 className="font-display text-4xl sm:text-5xl">Fish</h1>
        <p className="mt-3 text-muted">The water each fish needs, and who it gets along with.</p>
      </header>

      <FishFilters fish={fish} filter={filter} onChange={changeFilter} />

      <div className="mt-8">
        <section aria-label="Results">
          {error && <ErrorNotice message={error} onRetry={reload} />}
          {loading && !fish.length ? (
            <LoadingBlock label="Loading the catalogue…" />
          ) : (
            <>
              <div className="mb-4 flex items-center justify-between gap-4">
                <p className="text-sm whitespace-nowrap text-muted" aria-live="polite">
                  {results.length.toLocaleString()} fish
                </p>
                <div className="flex items-center gap-4 sm:gap-6">
                  <label className="flex items-center gap-2 text-sm whitespace-nowrap text-muted">
                    <input
                      type="checkbox"
                      checked={filter.photoOnly}
                      onChange={(event) => changeFilter({ ...filter, photoOnly: event.target.checked })}
                      className="size-4 accent-[var(--color-brand)]"
                    />
                    With a photo
                  </label>
                  <label className="flex items-center gap-2 text-sm whitespace-nowrap text-muted">
                    <span className="max-sm:sr-only">Sort by</span>
                    <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} className={filterClasses}>
                      <option value="name">Name</option>
                      <option value="family">Family</option>
                      <option value="temperature">Temperature</option>
                    </select>
                  </label>
                </div>
              </div>
              {results.length === 0 ? (
                <EmptyState title="No fish match" action={<Button variant="secondary" onClick={() => changeFilter(EMPTY_FILTER)}>Clear filters</Button>}>
                  Try a shorter name or fewer filters.
                </EmptyState>
              ) : (
                <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {results.slice(0, shown).map((entry, index) => (
                    <Fragment key={entry.id}>
                      {/* says why the order starts again here */}
                      {index === withPhoto && (
                        <h2 className={`col-span-full font-display text-lg ${index > 0 ? 'mt-6' : ''}`}>
                          No photo yet <span className="font-sans text-sm text-muted">{(results.length - withPhoto).toLocaleString()} fish</span>
                        </h2>
                      )}
                      <FishCard fish={entry} onOpen={open} />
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
      </div>

      <FishPanel fish={openFish} onClose={close} />
    </div>
  )
}
