// The shapes the fishtank api answers with, see the README for every endpoint

export type InSpeciesTemperament =
  | 'peaceful'
  | 'peaceful to males'
  | 'peaceful to females'
  | 'aggressive/territorial'
  | 'unknown'

export type CrossSpeciesTemperament = 'peaceful' | 'aggressive/territorial' | 'aggressive to smaller' | 'unknown'

export const IN_SPECIES_TEMPERAMENTS: InSpeciesTemperament[] = [
  'peaceful',
  'peaceful to males',
  'peaceful to females',
  'aggressive/territorial',
  'unknown',
]
export const CROSS_SPECIES_TEMPERAMENTS: CrossSpeciesTemperament[] = [
  'peaceful',
  'aggressive/territorial',
  'aggressive to smaller',
  'unknown',
]

export interface Picture {
  id: number
  url: string
  author: string | null
  licence: string
  credit: string
  source_url: string
  // FishBase, Wikimedia Commons or iNaturalist
  source: string
}

export interface Fish {
  id: number
  scientific_name: string
  common_name: string | null
  family_name: string
  minimum_size: number | null
  maximum_size: number | null
  minimum_ph: number
  maximum_ph: number
  minimum_water_hardness: number
  maximum_water_hardness: number
  minimum_temperature: number
  maximum_temperature: number
  reproduce_method: string | null
  origin: string | null
  in_species_temperament: InSpeciesTemperament
  cross_species_temperament: CrossSpeciesTemperament
  fishtank_position: string | null
  fishbase_spec_code: number | null
  // the smallest group a schooling fish feels safe in, null when not known or when it is happy alone
  minimum_group_size: number | null
  // 'Fishtank list' for the curated starting values, 'manual entry' once an admin sets it
  group_size_source: string | null
  data_source: string
  fishbase_url: string | null
  retired: boolean
  pictures: Picture[]
  // only in answers to admins
  fishtank_count?: number
}

export interface TankSize {
  length: number
  width: number
  height: number
}

export interface TankFish {
  id: number
  scientific_name: string
  common_name: string | null
  count: number
}

export type SpeciesKind = 'plant' | 'shrimp' | 'snail'

// a plant, shrimp or snail of the list in data/other_species.json
export interface OtherSpecies {
  key: string
  kind: SpeciesKind
  common_name: string
  scientific_name: string
  family_name: string
  // cm, the height of a plant
  size: number
  minimum_temperature: number
  maximum_temperature: number
  minimum_ph: number
  maximum_ph: number
  // null when it is not known, or does not matter much as for plants
  minimum_water_hardness: number | null
  maximum_water_hardness: number | null
  difficulty: 'easy' | 'medium' | 'hard'
  // only plants have these three
  light: 'low' | 'medium' | 'high' | null
  growth: 'slow' | 'medium' | 'fast' | null
  position: 'foreground' | 'midground' | 'background' | 'attached' | 'floating' | null
  note: string | null
  reference_url: string
  picture: Omit<Picture, 'id'>
}

export interface SpeciesWarning {
  kind: 'water' | 'eaten' | 'dug up'
  message: string
}

// how many of them live in a tank, and what may go wrong for them there
export interface TankSpecies {
  key: string
  kind: SpeciesKind
  common_name: string
  count: number
  warnings: SpeciesWarning[]
}

export interface Fishtank {
  key: string
  name: string | null
  size: TankSize
  saved: boolean
  fish: TankFish[]
  species: TankSpecies[]
  // set while the tank is shared read only at /shared/<share_token>
  share_token: string | null
  // advice only, the api never refuses a fish because of these
  stocking: Stocking
  warnings: TankWarning[]
  equipment: Equipment
  // set while the owner follows the new tank guide
  cycling_since: string | null
  water_change_schedule: WaterChangeSchedule | null
  created_at: string
  updated_at: string
  expires_at: string | null
}

// rules of thumb from fishtank/simulation/equipment.py
export interface Equipment {
  // flows in litres an hour, flow is null until the owner tells it
  filter: { flow: number | null; times_per_hour: number | null; minimum_flow: number; maximum_flow: number }
  // heaters is how many of watts each, 0 when the room is warm enough
  heater: { room_temperature: number; water_temperature: number; heaters: number; watts: number }
}

export type StockingLevel = 'empty' | 'comfortable' | 'nearly full' | 'overstocked'

// cm of adult fish against what the water holds comfortably, see fishtank/simulation/stocking.py
export interface Stocking {
  litres: number
  net_litres: number
  capacity_cm: number
  fish_cm: number
  share: number
  level: StockingLevel
  // fish without a known adult size, not counted in fish_cm
  uncounted_fish: number
}

export type TankWarning =
  | { kind: 'overstocked'; message: string }
  | { kind: 'group'; fish_id: number; count: number; minimum: number; message: string }
  | { kind: 'room'; fish_id: number; minimum_length: number; message: string }
  | { kind: 'filter'; message: string }

export type Role = 'user' | 'admin'

export interface User {
  id: number
  username: string
  role: Role
  created_at: string
}

export interface LoginAnswer {
  user: User
  token: string
  expires_at: string
}

export interface Compatibility {
  compatible: number[]
  incompatible: { id: number; reason: string }[]
}

// a fish in the tank that keeps another one out, and every reason for it
export interface Conflict {
  fish_id: number
  count: number
  reasons: { kind: ConflictKind; message: string }[]
}

export type ConflictKind = 'temperature' | 'ph' | 'hardness' | 'own kind' | 'unknown temperament' | 'territorial' | 'attacks smaller'

// what an owner can change about a tank
export interface TankChanges {
  name?: string | null
  size?: TankSize
  filter_flow?: number | null
  room_temperature?: number | null
}

// the largest group of new species that can all join together, best first, any first part of it can be added at once
export interface Suggestions {
  suggestions: number[]
  // the size of the whole group, suggestions holds at most the limit asked for
  group_size: number
  // false when the search ran out of time, a larger group may exist
  complete: boolean
}

// the fields an admin sends to create or change a fish
export type FishInput = Partial<
  Omit<Fish, 'id' | 'fishbase_url' | 'retired' | 'pictures' | 'fishtank_count' | 'group_size_source'>
>

// what an admin sends to link a picture to a fish
export interface PictureInput {
  url: string
  source_url: string
  licence: string
  source: string
  author: string | null
}

// a tank as the people it is shared with see it: no key, nothing that changes it
export interface SharedFishtank {
  share_token: string
  name: string | null
  owner: string | null
  size: TankSize
  fish: TankFish[]
  species: TankSpecies[]
  stocking: Stocking
  warnings: TankWarning[]
  updated_at: string
}

// a retired fish left out of a copied tank
export interface SkippedFish {
  id: number
  scientific_name: string
  common_name: string | null
}

export interface TemperamentSuggestion {
  id: number
  fish_id: number
  username: string | null
  in_species_temperament: InSpeciesTemperament
  cross_species_temperament: CrossSpeciesTemperament
  minimum_size: number | null
  maximum_size: number | null
  minimum_group_size: number | null
  note: string | null
  status: 'pending' | 'approved' | 'rejected'
  created_at: string
  reviewed_by: string | null
  reviewed_at: string | null
  fish: Pick<Fish, 'id' | 'scientific_name' | 'common_name' | 'retired' | 'in_species_temperament' | 'cross_species_temperament'>
}

export interface ImportRow {
  row: number
  id: number | null
  scientific_name: string | null
  changes: Record<string, { from: unknown; to: unknown }>
  error: string | null
  field: string | null
}

export interface ImportResult {
  rows: ImportRow[]
  changed: number
  errors: number
  applied: boolean
}

export interface AuditEvent {
  id: number
  username: string | null
  action: string
  fish_id: number | null
  target_user_id: number | null
  details: Record<string, unknown> | null
  created_at: string
}

export type Measure = 'temperature' | 'ph' | 'hardness' | 'ammonia' | 'nitrite' | 'nitrate'

// one water test, water change or note, or several of them at once
export interface DiaryEntry extends Record<Measure, number | null> {
  id: number
  logged_at: string
  // percent of the water that was replaced
  water_change: number | null
  note: string | null
}

export type DiaryInput = Partial<Omit<DiaryEntry, 'id'>>

export interface Diary {
  // newest first
  entries: DiaryEntry[]
  // the latest value of each measure, the range that is good for all fish in the tank now, and what is wrong with the value
  water: {
    measure: Measure
    value: number
    logged_at: string
    good: { min: number; max: number } | null
    problem: string | null
  }[]
  // null unless the owner follows the new tank guide
  guide: Guide | null
  water_change_schedule: WaterChangeSchedule | null
}

// due_at is null while the tank follows the new tank guide, it should not get a water change then
export interface WaterChangeSchedule {
  days: number
  due_at: string | null
}

export interface Reminder {
  key: string
  name: string | null
  days: number
  due_at: string
}

export type GuideStep = 'dose' | 'ammonia' | 'nitrite' | 'proof' | 'ready'

export interface Guide {
  since: string
  step: GuideStep
  // when the ammonia of the last check was added, while waiting for the test a day later
  dosed_at: string | null
  tips: string[]
}
