import { expect, it } from 'vitest'

import { dayOf } from './newTank'

it('counts the first day as day 1', () => {
  const now = Date.parse('2026-01-10T12:00:00Z')
  expect(dayOf('2026-01-10T11:00:00Z', now)).toBe(1)
  expect(dayOf('2026-01-09T11:00:00Z', now)).toBe(2)
  // the clock of the device can be a little behind the server's
  expect(dayOf('2026-01-10T12:05:00Z', now)).toBe(1)
})
