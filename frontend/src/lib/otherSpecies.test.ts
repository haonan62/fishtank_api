import { describe, expect, it } from 'vitest'

import { countKinds } from './otherSpecies'

describe('countKinds', () => {
  it('adds up each kind in a fixed order', () => {
    expect(
      countKinds([
        { kind: 'snail', count: 1 },
        { kind: 'plant', count: 2 },
        { kind: 'plant', count: 3 },
        { kind: 'shrimp', count: 1 },
      ]),
    ).toBe('5 plants, 1 shrimp, 1 snail')
    expect(countKinds([])).toBe('')
  })
})
