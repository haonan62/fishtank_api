import { useMemo } from 'react'

import type { Fish } from '../api/types'
import { matchesSearch, tankLevel, temperamentGroup, type TankLevel, type TemperamentGroup } from '../lib/fish'
import { chipClasses, filterFieldClasses } from './ui'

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

const TEMPERAMENTS: { value: TemperamentGroup; label: string }[] = [
  { value: 'peaceful', label: 'Peaceful' },
  { value: 'aggressive', label: 'Aggressive' },
  { value: 'solo', label: 'Solo only' },
]

const LEVELS: { value: TankLevel; label: string }[] = [
  { value: 'top', label: 'Top' },
  { value: 'middle', label: 'Middle' },
  { value: 'bottom', label: 'Bottom' },
]

// One of the options or none of them, pressing the chosen one again takes the filter off
function Chips<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[]
  value: T | 'all'
  onChange: (value: T | 'all') => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(value === option.value ? 'all' : option.value)}
          className={chipClasses(value === option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function SearchBox({
  value,
  onChange,
  placeholder = 'Search by name or family',
  large = false,
  className = '',
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  large?: boolean
  className?: string
}) {
  return (
    <div className={`relative ${className}`}>
      <svg
        viewBox="0 0 24 24"
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted ${large ? 'left-5 size-5' : 'left-4 size-4'}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden
      >
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="M15.5 15.5 L21 21" />
      </svg>
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`w-full rounded-full bg-panel text-ink placeholder:text-muted hover:bg-surface-2 ${large ? 'h-14 pr-5 pl-13' : 'h-11 pr-4 pl-10 text-sm'}`}
      />
    </div>
  )
}

// The filters in a row above the catalogue, or compact with a search box in the narrow list next to a tank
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

  const temperament = (
    <Chips label="Temperament" options={TEMPERAMENTS} value={filter.temperament} onChange={(value) => set('temperament', value)} />
  )
  const water = (
    <>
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
        className={compact ? filterFieldClasses : `${filterFieldClasses} max-w-24`}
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
        className={compact ? filterFieldClasses : `${filterFieldClasses} max-w-24`}
      />
    </>
  )
  const family = (
    <select
      aria-label="Family"
      value={filter.family}
      onChange={(event) => set('family', event.target.value)}
      className={compact ? filterFieldClasses : `${filterFieldClasses} max-w-36 sm:max-w-44`}
    >
      <option value="">All {families.length} families</option>
      {families.map((entry) => (
        <option key={entry} value={entry}>
          {entry}
        </option>
      ))}
    </select>
  )
  const clear = isFiltering(filter) && (
    <button type="button" onClick={() => onChange(EMPTY_FILTER)} className="h-9 px-1 text-sm font-medium text-brand hover:underline">
      Clear filters
    </button>
  )

  if (compact) {
    return (
      <div className="space-y-3">
        <SearchBox value={filter.search} onChange={(value) => set('search', value)} />
        {temperament}
        {family}
        <div className="grid grid-cols-2 gap-2">{water}</div>
        {clear}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {temperament}
      <Chips label="Level in the tank" options={LEVELS} value={filter.level} onChange={(value) => set('level', value)} />
      <button type="button" aria-pressed={filter.photoOnly} onClick={() => set('photoOnly', !filter.photoOnly)} className={chipClasses(filter.photoOnly)}>
        With a photo
      </button>
      {family}
      {water}
      {clear}
    </div>
  )
}
