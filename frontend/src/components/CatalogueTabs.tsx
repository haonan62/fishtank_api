import { NavLink } from 'react-router'

import { KIND_INFO, SPECIES_KINDS } from '../lib/otherSpecies'

const TABS = [
  { path: '/fish', label: 'Fish' },
  ...SPECIES_KINDS.map((kind) => ({
    path: KIND_INFO[kind].path,
    label: KIND_INFO[kind].many[0]!.toUpperCase() + KIND_INFO[kind].many.slice(1),
  })),
]

export const CATALOGUE_PATHS = TABS.map((tab) => tab.path)

export function CatalogueTabs() {
  return (
    <nav aria-label="Catalogue" className="mb-6 flex gap-1.5 overflow-x-auto">
      {TABS.map((tab) => (
        <NavLink
          key={tab.path}
          to={tab.path}
          className={({ isActive }) =>
            `rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap ${isActive ? 'bg-brand text-on-brand' : 'bg-surface-2 text-muted hover:text-ink'}`
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
