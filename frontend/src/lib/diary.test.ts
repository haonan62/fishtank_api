import { describe, expect, it } from 'vitest'

import type { DiaryEntry } from '../api/types'
import { draftOf, niceTicks, pointsOf, readDraft, readNumber } from './diary'

const entry = (values: Partial<DiaryEntry>): DiaryEntry => ({
  id: 1,
  logged_at: '2026-01-05T10:00:42Z',
  temperature: null,
  ph: null,
  hardness: null,
  ammonia: null,
  nitrite: null,
  nitrate: null,
  water_change: null,
  note: null,
  ...values,
})

describe('readNumber', () => {
  it('reads what people type', () => {
    expect(['7', ' 7.2 ', '7,2', '.5', '0', ''].map(readNumber)).toEqual([7, 7.2, 7.2, 0.5, 0, null])
    expect(['-1', 'abc', '7.', '1e3', '1,2,3'].map(readNumber).every(Number.isNaN)).toBe(true)
  })
})

describe('readDraft', () => {
  const now = new Date('2026-01-10T12:00:00Z')
  const empty = draftOf(null, now)

  it('needs something to keep', () => {
    expect(readDraft(empty, empty, now.getTime()).errors.form).toBeDefined()
    expect(readDraft({ ...empty, ammonia: '0' }, empty, now.getTime())).toMatchObject({ errors: {}, input: { ammonia: 0, ph: null } })
  })

  it('names the field that is wrong', () => {
    const { errors } = readDraft({ ...empty, ph: '15', nitrate: 'x', water_change: '12.5' }, empty, now.getTime())
    expect(Object.keys(errors).sort()).toEqual(['nitrate', 'ph', 'water_change'])
  })

  it('sends the time only when it was changed', () => {
    const original = draftOf(entry({ ph: 7 }))
    expect(readDraft({ ...original, ph: '6.5' }, original).input).not.toHaveProperty('logged_at')
    const moved = readDraft({ ...original, logged_at: '2026-01-04T08:30' }, original)
    expect(moved.input.logged_at).toBe(new Date('2026-01-04T08:30').toISOString())
    expect(readDraft({ ...original, logged_at: '2099-01-04T08:30' }, original).errors.logged_at).toBeDefined()
  })
})

describe('the chart', () => {
  it('draws one measure, oldest first', () => {
    const entries = [entry({ ph: 7 }), entry({ note: 'x' }), entry({ ph: 6, logged_at: '2026-01-01T00:00:00Z' })]
    expect(pointsOf(entries, 'ph').map((point) => point.value)).toEqual([6, 7])
  })

  it('has round ticks around the values', () => {
    expect(niceTicks(0, 40)).toEqual([0, 10, 20, 30, 40])
    expect(niceTicks(6.4, 7.3)).toEqual([6.4, 6.6, 6.8, 7, 7.2, 7.4])
    for (const [low, high] of [[0, 0], [7, 7], [0, 0.25], [23, 27], [0, 1000]] as const) {
      const ticks = niceTicks(low, high)
      expect(ticks[0]).toBeLessThanOrEqual(low)
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(high)
      expect(ticks.length).toBeGreaterThan(1)
      expect(ticks.length).toBeLessThan(8)
    }
  })
})
