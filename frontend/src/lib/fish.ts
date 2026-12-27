import type { CrossSpeciesTemperament, Fish, InSpeciesTemperament } from '../api/types'

// 146 fish have no common name, their scientific name is their name then
// Fish with a photo first, each half in the order asked for
export function photosFirst(order: (a: Fish, b: Fish) => number) {
  return (a: Fish, b: Fish) => Number(a.pictures.length === 0) - Number(b.pictures.length === 0) || order(a, b)
}

export function displayName(fish: Pick<Fish, 'common_name' | 'scientific_name'>) {
  return fish.common_name ?? fish.scientific_name
}

// A fish whose temperament is not known yet can only be kept alone, the simulation refuses any company
export function isSoloOnly(fish: Pick<Fish, 'cross_species_temperament' | 'in_species_temperament'>) {
  return fish.cross_species_temperament === 'unknown' || fish.in_species_temperament === 'unknown'
}

export type TemperamentGroup = 'peaceful' | 'aggressive' | 'solo'

export function temperamentGroup(fish: Fish): TemperamentGroup {
  if (isSoloOnly(fish)) return 'solo'
  return fish.cross_species_temperament === 'peaceful' ? 'peaceful' : 'aggressive'
}

export const CROSS_SPECIES_TEXT: Record<CrossSpeciesTemperament, string> = {
  peaceful: 'Peaceful with other species',
  'aggressive/territorial': 'Territorial, does not share a tank with other species',
  'aggressive to smaller': 'Attacks fish smaller than itself',
  unknown: 'Temperament not known yet, can only be kept alone',
}

export const IN_SPECIES_TEXT: Record<InSpeciesTemperament, string> = {
  peaceful: 'Lives peacefully with its own kind',
  'peaceful to males': 'Only peaceful towards males of its kind, keep one',
  'peaceful to females': 'Only peaceful towards females of its kind, keep one',
  'aggressive/territorial': 'Fights its own kind, keep one',
  unknown: 'Behaviour with its own kind is not known yet',
}

export function crossSpeciesSummary(fish: Fish) {
  if (fish.cross_species_temperament === 'aggressive to smaller' && fish.maximum_size !== null) {
    return `Attacks fish smaller than ${fish.maximum_size} cm`
  }
  return CROSS_SPECIES_TEXT[fish.cross_species_temperament]
}

export type TankLevel = 'top' | 'middle' | 'bottom'

export function tankLevel(fish: Pick<Fish, 'fishtank_position'>): TankLevel {
  const position = fish.fishtank_position?.toLowerCase() ?? ''
  if (position.startsWith('top')) return 'top'
  if (position.startsWith('bottom')) return 'bottom'
  return 'middle'
}

// The api explains a refusal with scientific names, the title says what it means in a few words
// fish is the fish that was refused, when known: a solo only fish refuses its own kind for lack of knowledge, not out of spite
export function alarmTitle(reason: string, fish?: Pick<Fish, 'cross_species_temperament' | 'in_species_temperament'>) {
  const text = reason.toLowerCase()
  if (text.includes('temperature')) return 'They need different water temperatures'
  if (text.includes('ph ranges')) return 'They need water of a different pH'
  if (text.includes('hardness')) return 'They need water of a different hardness'
  if (text.includes('in species')) return fish && isSoloOnly(fish) ? 'This fish can only be kept alone' : 'This fish fights its own kind'
  if (text.includes('not known yet')) return 'This fish can only be kept alone'
  if (text.includes('competition')) return 'These fish would not get along'
  if (text.includes('retired')) return 'This fish is no longer in the catalogue'
  if (text.includes('no such fish')) return 'That fish is not in the tank'
  return 'This fish cannot join the tank'
}

// a soft colour per family, so the drawn fish of one family look alike
export function familyHue(familyName: string) {
  let hash = 0
  for (const character of familyName) hash = (hash * 31 + character.charCodeAt(0)) >>> 0
  return hash % 360
}

export interface Range {
  min: number
  max: number
}

// what fish, shrimp and snails have in common, the hardness some snails need is not known
export type WaterNeeds = Pick<Fish, 'minimum_temperature' | 'maximum_temperature' | 'minimum_ph' | 'maximum_ph'> & {
  minimum_water_hardness: number | null
  maximum_water_hardness: number | null
}

export interface WaterConditions {
  // null when nothing suits all of them
  temperature: Range | null
  ph: Range | null
  hardness: Range | null
  // some of the shrimp and snails share no water with the fish, they are left out
  leftOut: boolean
}

function overlap(ranges: [number | null, number | null][]): Range | null {
  const known = ranges.flatMap(([min, max]) => (min === null || max === null ? [] : [{ min, max }]))
  if (known.length === 0) return null
  const range = { min: Math.max(...known.map((one) => one.min)), max: Math.min(...known.map((one) => one.max)) }
  return range.min <= range.max ? range : null
}

// The water every animal in the tank is happy in: the overlap of their ranges
// Returns null for a tank without animals. The simulation only lets fish in whose ranges overlap, shrimp and snails
// are never refused, so one that shares no water with the others is left out
export function waterConditions(fish: WaterNeeds[], others: WaterNeeds[] = []): WaterConditions | null {
  if (fish.length + others.length === 0) return null
  let leftOut = false
  const shared = (range: (one: WaterNeeds) => [number | null, number | null]) => {
    const together = fish.map(range)
    for (const other of others.map(range)) {
      if (other[0] === null) continue
      if (together.length === 0 || overlap([...together, other])) together.push(other)
      else leftOut = true
    }
    return overlap(together)
  }
  const temperature = shared((one) => [one.minimum_temperature, one.maximum_temperature])
  const ph = shared((one) => [one.minimum_ph, one.maximum_ph])
  const hardness = shared((one) => [one.minimum_water_hardness, one.maximum_water_hardness])
  return { temperature, ph, hardness, leftOut }
}

export function formatRange(range: Range, unit = '', digits = 0) {
  const low = range.min.toFixed(digits)
  const high = range.max.toFixed(digits)
  return low === high ? `${low}${unit}` : `${low}–${high}${unit}`
}

// matches common and scientific names, ignoring case and accents
export function matchesSearch(fish: Fish, search: string) {
  const query = normalise(search.trim())
  if (!query) return true
  return normalise(`${fish.common_name ?? ''} ${fish.scientific_name} ${fish.family_name}`).includes(query)
}

function normalise(text: string) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}
