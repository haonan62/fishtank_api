import type { Fish } from '../api/types'
import { crossSpeciesSummary, temperamentGroup } from '../lib/fish'
import { Badge } from './ui'

// quiet leaves out peaceful, which is what most fish are
export function TemperamentBadge({ fish, quiet = false }: { fish: Fish; quiet?: boolean }) {
  const group = temperamentGroup(fish)
  if (quiet && group === 'peaceful') return null
  if (group === 'solo') {
    return (
      <Badge tone="warn" title="Its temperament is not known yet, so it can only be kept alone">
        Solo only
      </Badge>
    )
  }
  if (group === 'peaceful') return <Badge tone="ok">Peaceful</Badge>
  return (
    <Badge tone="danger" title={crossSpeciesSummary(fish)}>
      {fish.cross_species_temperament === 'aggressive to smaller' ? 'Hunts smaller fish' : 'Territorial'}
    </Badge>
  )
}
