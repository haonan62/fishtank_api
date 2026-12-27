import { expect, test } from 'vitest'

import type { Fish } from '../api/types'
import { similarFish } from './similarFish'

const fish = (id: number, changes: Partial<Fish> = {}) =>
  ({ id, common_name: `Fish ${id}`, family_name: 'Tetras', maximum_size: 4, fishtank_position: 'Middle levels', pictures: [], ...changes }) as Fish

test('prefers the family, then level and size, and never the fish itself', () => {
  const wanted = fish(1)
  const large = fish(2, { family_name: 'Cichlids', maximum_size: 40 })
  const alike = fish(3, { family_name: 'Barbs', maximum_size: 5 })
  const relative = fish(4, { fishtank_position: 'Top levels' })
  expect(similarFish(wanted, [large, alike, wanted, relative]).map((one) => one.id)).toEqual([4, 3, 2])
  expect(similarFish(wanted, [large, alike, relative], 1).map((one) => one.id)).toEqual([4])
})

test('works without known sizes', () => {
  const wanted = fish(1, { maximum_size: null })
  expect(similarFish(wanted, [fish(2, { family_name: 'Barbs' }), fish(3)]).map((one) => one.id)).toEqual([3, 2])
})
