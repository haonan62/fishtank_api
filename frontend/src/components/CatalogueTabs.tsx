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
    <nav aria-label="Catalogue" className="mb-8 flex gap-6 overflow-x-auto border-b border-line">
      {TABS.map((tab) => (
        <NavLink
          key={tab.path}
          to={tab.path}
          className={({ isActive }) =>
            `-outline-offset-2 border-b-2 pb-3 text-sm whitespace-nowrap ${isActive ? 'border-brand font-medium text-ink' : 'border-transparent text-muted hover:text-ink'}`
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
