import type { Fish } from '../api/types'
import { displayName, tankLevel } from './fish'

// Fish that could take the place of one that cannot join: of the same family first, then those that swim at the same
// level and grow about as large. candidates are the fish that can join
export function similarFish(fish: Fish, candidates: Fish[], limit = 4) {
  const score = (other: Fish) => {
    const sizes = fish.maximum_size !== null && other.maximum_size !== null ? Math.abs(Math.log(other.maximum_size / fish.maximum_size)) : 1
    return (
      (other.family_name === fish.family_name ? 4 : 0) +
      (tankLevel(other) === tankLevel(fish) ? 1 : 0) +
      (other.pictures.length > 0 ? 1 : 0) -
      Math.min(sizes, 3)
    )
  }
  return candidates
    .filter((other) => other.id !== fish.id)
    .map((other) => ({ other, points: score(other) }))
    .sort((a, b) => b.points - a.points || displayName(a.other).localeCompare(displayName(b.other)))
    .slice(0, limit)
    .map(({ other }) => other)
}
