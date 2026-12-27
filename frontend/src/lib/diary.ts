import type { DiaryEntry, DiaryInput, Measure } from '../api/types'

export interface MeasureInfo {
  key: Measure
  label: string
  unit: string
  // the highest value the api takes
  highest: number
}

export const MEASURES: MeasureInfo[] = [
  { key: 'temperature', label: 'Temperature', unit: '°C', highest: 45 },
  { key: 'ph', label: 'pH', unit: '', highest: 14 },
  { key: 'hardness', label: 'Hardness', unit: 'dGH', highest: 100 },
  { key: 'ammonia', label: 'Ammonia', unit: 'mg/l', highest: 50 },
  { key: 'nitrite', label: 'Nitrite', unit: 'mg/l', highest: 50 },
  { key: 'nitrate', label: 'Nitrate', unit: 'mg/l', highest: 1000 },
]

export function formatValue(measure: MeasureInfo, value: number) {
  const text = String(Math.round(value * 100) / 100)
  return measure.unit ? `${text} ${measure.unit}` : text
}

export interface Point {
  time: number
  value: number
}

// the values of one measure, oldest first
export function pointsOf(entries: DiaryEntry[], measure: Measure): Point[] {
  return entries
    .flatMap((entry) => (entry[measure] === null ? [] : [{ time: Date.parse(entry.logged_at), value: entry[measure] }]))
    .sort((a, b) => a.time - b.time)
}

// round numbers that cover low to high, about four steps
export function niceTicks(low: number, high: number): number[] {
  const span = high - low || Math.abs(high) || 1
  const power = 10 ** Math.floor(Math.log10(span / 4))
  const step = [1, 2, 5, 10].map((factor) => factor * power).find((candidate) => span / candidate <= 5)!
  const first = Math.floor(low / step + 1e-9)
  const last = Math.max(Math.ceil(high / step - 1e-9), first + 1)
  return Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toPrecision(10)))
}

// what an <input type="datetime-local"> holds, in the person's own timezone
export function toLocalInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export type DiaryDraft = Record<Measure | 'water_change' | 'note' | 'logged_at', string>

export function draftOf(entry: DiaryEntry | null, now = new Date()): DiaryDraft {
  const text = (value: number | string | null | undefined) => (value === null || value === undefined ? '' : String(value))
  return {
    logged_at: toLocalInput(entry ? new Date(entry.logged_at) : now),
    temperature: text(entry?.temperature),
    ph: text(entry?.ph),
    hardness: text(entry?.hardness),
    ammonia: text(entry?.ammonia),
    nitrite: text(entry?.nitrite),
    nitrate: text(entry?.nitrate),
    water_change: text(entry?.water_change),
    note: text(entry?.note),
  }
}

// a number as people type it, 7,2 included. Empty is null, anything else that is no number is NaN
export function readNumber(text: string): number | null {
  const trimmed = text.trim().replace(',', '.')
  if (trimmed === '') return null
  return /^\d+(\.\d+)?$|^\.\d+$/.test(trimmed) ? Number(trimmed) : NaN
}

export type DraftErrors = Partial<Record<keyof DiaryDraft | 'form', string>>

// What to send to the api, or what is wrong with the draft. logged_at is left out when unchanged,
// the input has no seconds and would move the entry
export function readDraft(draft: DiaryDraft, original: DiaryDraft, now = Date.now()): { input: DiaryInput; errors: DraftErrors } {
  const input: DiaryInput = {}
  const errors: DraftErrors = {}
  for (const { key, highest } of MEASURES) {
    const value = readNumber(draft[key])
    if (value !== null && !(value <= highest)) errors[key] = `A number from 0 to ${highest}`
    input[key] = value
  }
  const change = readNumber(draft.water_change)
  if (change !== null && !(Number.isInteger(change) && change >= 1 && change <= 100)) errors.water_change = 'A whole number from 1 to 100'
  input.water_change = change
  input.note = draft.note.trim() || null
  if (draft.logged_at !== original.logged_at) {
    const time = new Date(draft.logged_at).getTime()
    if (Number.isNaN(time)) errors.logged_at = 'Please pick a date and time'
    else if (time > now) errors.logged_at = 'This is in the future'
    else input.logged_at = new Date(time).toISOString()
  }
  const { logged_at: _, ...content } = input
  if (Object.values(content).every((value) => value === null)) errors.form = 'Fill in at least one test, a water change or a note.'
  return { input, errors }
}
