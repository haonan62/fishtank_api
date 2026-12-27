import { describe, expect, it } from 'vitest'

import { daysUntil, dueText } from './reminders'

describe('daysUntil', () => {
  // local times, so the test holds in every timezone
  const now = new Date(2026, 11, 27, 9, 0)
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString()

  it('counts calendar days, not hours', () => {
    expect(daysUntil(at(27, 23), now)).toBe(0)
    expect(daysUntil(at(27, 1), now)).toBe(0)
    expect(daysUntil(at(28, 1), now)).toBe(1)
    expect(daysUntil(at(25, 23), now)).toBe(-2)
  })
  it('says it in words', () => {
    expect([0, 1, 5, -1, -3].map(dueText)).toEqual(['due today', 'due tomorrow', 'due in 5 days', '1 day overdue', '3 days overdue'])
  })
})
