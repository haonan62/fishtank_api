import { NavLink } from 'react-router'

import { KIND_INFO, SPECIES_KINDS } from '../lib/otherSpecies'
import { SearchBox } from './FishFilters'

const TABS = [
  { path: '/fish', label: 'Fish' },
  ...SPECIES_KINDS.map((kind) => ({
    path: KIND_INFO[kind].path,
    label: KIND_INFO[kind].many[0]!.toUpperCase() + KIND_INFO[kind].many.slice(1),
  })),
]

export const CATALOGUE_PATHS = TABS.map((tab) => tab.path)

// The title and search of a catalogue page, and the tabs to the others
export function CatalogueHeader({
  title,
  intro,
  search,
  onSearch,
  searchLabel,
}: {
  title: string
  intro: string
  search: string
  onSearch: (search: string) => void
  searchLabel: string
}) {
  return (
    <header className="mb-5">
      <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="font-display text-4xl sm:text-[2.8rem] sm:leading-tight">{title}</h1>
          <p className="mt-1 max-w-xl text-muted">{intro}</p>
        </div>
        <SearchBox large value={search} onChange={onSearch} placeholder={searchLabel} className="flex-1 basis-72 sm:max-w-lg" />
      </div>
      <nav aria-label="Catalogue" className="mt-5 flex overflow-x-auto border-b border-line">
        {TABS.map((tab) => (
          <NavLink
            key={tab.path}
            to={tab.path}
            className={({ isActive }) =>
              `flex h-12 items-center border-b-[3px] px-5 text-sm font-medium whitespace-nowrap transition-colors -outline-offset-2 ${isActive ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink'}`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
