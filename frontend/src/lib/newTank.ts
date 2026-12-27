import type { GuideStep } from '../api/types'

// The steps of the new tank guide, the api works out which one a tank is at (fishtank/simulation/cycling.py)
export const GUIDE_STEPS: { key: GuideStep; title: string; when: string; text: string }[] = [
  {
    key: 'dose',
    title: 'Set up the tank and add ammonia',
    when: 'Day 1',
    text: 'Fill the tank with water treated with a conditioner, and run the filter and heater. Then add bottled ammonia made for aquariums, following its label, until a test shows about 2 mg/l. It feeds the bacteria your filter needs.',
  },
  {
    key: 'ammonia',
    title: 'Wait for nitrite',
    when: 'Often 1 to 2 weeks',
    text: 'The first bacteria turn ammonia into nitrite. Test ammonia and nitrite every two or three days. When ammonia falls below 1 mg/l, bring it back to about 2.',
  },
  {
    key: 'nitrite',
    title: 'Wait until ammonia and nitrite are both 0',
    when: 'Often 2 to 5 weeks',
    text: 'Other bacteria turn nitrite into nitrate, which is much less harmful. They grow slowly, so nitrite can stay high for a while. Keep testing, and add a little ammonia when it runs out so the bacteria do not starve.',
  },
  {
    key: 'proof',
    title: 'Check that the filter keeps up',
    when: '1 day',
    text: 'Bring ammonia to about 2 mg/l once more and write down the test. Test ammonia and nitrite again 24 hours later: when both are 0, the filter can handle fish. If not, wait a few days and try again.',
  },
  {
    key: 'ready',
    title: 'Bring in the first fish',
    when: 'After 4 to 8 weeks in all',
    text: 'Change enough water to bring nitrate to 40 mg/l or less. Then start with a few hardy fish and add more over the next weeks, testing after each group, so the bacteria can grow with them.',
  },
]

export function dayOf(since: string, now = Date.now()) {
  return Math.max(1, Math.floor((now - Date.parse(since)) / (24 * 3600 * 1000)) + 1)
}
