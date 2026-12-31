import { useMemo } from 'react'

import type { Fish } from '../api/types'
import { matchesSearch, tankLevel, temperamentGroup, type TankLevel, type TemperamentGroup } from '../lib/fish'
import { filterClasses } from './ui'

export interface FishFilter {
  search: string
  family: string
  temperament: TemperamentGroup | 'all'
  level: TankLevel | 'all'
  // the water the user keeps, a fish matches when the value lies in its range
  temperature: string
  ph: string
  photoOnly: boolean
}

export const EMPTY_FILTER: FishFilter = {
  search: '',
  family: '',
  temperament: 'all',
  level: 'all',
  temperature: '',
  ph: '',
  photoOnly: false,
}

export function isFiltering(filter: FishFilter) {
  return JSON.stringify(filter) !== JSON.stringify(EMPTY_FILTER)
}

export function filterFish(fish: Fish[], filter: FishFilter) {
  const temperature = filter.temperature === '' ? null : Number(filter.temperature)
  const ph = filter.ph === '' ? null : Number(filter.ph)
  return fish.filter(
    (entry) =>
      matchesSearch(entry, filter.search) &&
      (!filter.family || entry.family_name === filter.family) &&
      (filter.temperament === 'all' || temperamentGroup(entry) === filter.temperament) &&
      (filter.level === 'all' || tankLevel(entry) === filter.level) &&
      (temperature === null || Number.isNaN(temperature) ||
        (entry.minimum_temperature <= temperature && temperature <= entry.maximum_temperature)) &&
      (ph === null || Number.isNaN(ph) || (entry.minimum_ph <= ph && ph <= entry.maximum_ph)) &&
      (!filter.photoOnly || entry.pictures.length > 0),
  )
}

const TEMPERAMENTS: { value: FishFilter['temperament']; label: string }[] = [
  { value: 'all', label: 'Any temperament' },
  { value: 'peaceful', label: 'Peaceful' },
  { value: 'aggressive', label: 'Aggressive' },
  { value: 'solo', label: 'Solo only' },
]

const LEVELS: { value: FishFilter['level']; label: string }[] = [
  { value: 'all', label: 'Any level' },
  { value: 'top', label: 'Top' },
  { value: 'middle', label: 'Middle' },
  { value: 'bottom', label: 'Bottom' },
]

export function SearchBox({
  value,
  onChange,
  placeholder = 'Search by name or family',
  className = '',
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <div className={`relative ${className}`}>
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="M15.5 15.5 L21 21" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`${filterClasses} w-full pl-9`}
      />
    </div>
  )
}

// One row above the catalogue, or compact in the narrow list next to a tank
export function FishFilters({
  fish,
  filter,
  onChange,
  compact = false,
}: {
  fish: Fish[]
  filter: FishFilter
  onChange: (filter: FishFilter) => void
  compact?: boolean
}) {
  const families = useMemo(() => [...new Set(fish.map((entry) => entry.family_name))].sort(), [fish])
  const set = <K extends keyof FishFilter>(key: K, value: FishFilter[K]) => onChange({ ...filter, [key]: value })

  const field = `${filterClasses} w-full ${compact ? '' : 'sm:w-auto'}`

  return (
    <div className={compact ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center'}>
      <SearchBox value={filter.search} onChange={(value) => set('search', value)} className={compact ? 'col-span-2' : 'col-span-2 sm:w-72'} />
      <select
        aria-label="Temperament"
        value={filter.temperament}
        onChange={(event) => set('temperament', event.target.value as FishFilter['temperament'])}
        className={field}
      >
        {TEMPERAMENTS.map((option) => (
          <option key={option.value} value={option.value}>
            {compact && option.value === 'all' ? 'Temperament' : option.label}
          </option>
        ))}
      </select>
      {!compact && (
        <select aria-label="Level in the tank" value={filter.level} onChange={(event) => set('level', event.target.value as FishFilter['level'])} className={field}>
          {LEVELS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
      <select aria-label="Family" value={filter.family} onChange={(event) => set('family', event.target.value)} className={`${field} ${compact ? '' : 'sm:max-w-40'}`}>
        <option value="">{compact ? 'Family' : 'Any family'}</option>
        {families.map((family) => (
          <option key={family} value={family}>
            {family}
          </option>
        ))}
      </select>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        max={45}
        value={filter.temperature}
        onChange={(event) => set('temperature', event.target.value)}
        placeholder="Your °C"
        aria-label="Fits water of this temperature, in °C"
        title="Only fish that are happy at this temperature"
        className={`${field} ${compact ? '' : 'sm:min-w-24 sm:max-w-24'}`}
      />
      <input
        type="number"
        inputMode="decimal"
        step={0.1}
        min={0}
        max={14}
        value={filter.ph}
        onChange={(event) => set('ph', event.target.value)}
        placeholder="Your pH"
        aria-label="Fits water of this pH"
        title="Only fish that are happy at this pH"
        className={`${field} ${compact ? '' : 'sm:min-w-24 sm:max-w-24'}`}
      />
      {!compact && (
        <label className="flex items-center gap-2 px-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={filter.photoOnly}
            onChange={(event) => set('photoOnly', event.target.checked)}
            className="size-4 accent-[var(--color-brand)]"
          />
          With a photo
        </label>
      )}
      {isFiltering(filter) && (
        <button type="button" onClick={() => onChange(EMPTY_FILTER)} className={`px-1 text-left text-sm text-brand hover:underline ${compact ? 'col-span-2' : ''}`}>
          Clear filters
        </button>
      )}
    </div>
  )
}
