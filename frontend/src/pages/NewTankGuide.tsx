import { Link } from 'react-router'

import { useAuth } from '../auth/AuthContext'
import { Button, buttonClasses } from '../components/ui'
import { GUIDE_STEPS } from '../lib/newTank'
import { useBuildTank } from './Home'
import { usePageTitle } from '../lib/usePageTitle'

// How to get a new tank ready for fish, for everyone. The diary of a saved tank follows the same steps
export function NewTankGuide() {
  usePageTitle('Start a new tank')
  const { user } = useAuth()
  const { build, busy } = useBuildTank()
  return (
    <article className="mx-auto max-w-2xl px-4 pt-3 pb-10 sm:px-6 md:pt-10">
      <h1 className="font-display text-4xl sm:text-[2.8rem] sm:leading-tight">Start a new tank</h1>
      <p className="mt-3 text-lg text-muted">Get the water ready before the fish arrive. It takes four to eight weeks, and it is what most often goes wrong in a first tank.</p>

      <h2 className="mt-10 font-display text-xl">Why wait?</h2>
      <p className="mt-2 leading-relaxed">
        Fish give off ammonia, which is poisonous to them. In a tank that has been running for a while, bacteria in the filter turn it into nitrite,
        also poisonous, and then into nitrate, which is much less harmful. A new filter has hardly any of these bacteria. Growing them first, without
        fish, is called cycling.
      </p>

      <h2 className="mt-8 font-display text-xl">What you need</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed">
        <li>A tank with a filter and, for tropical fish, a heater</li>
        <li>Water conditioner, tap water often holds chlorine that kills the bacteria</li>
        <li>Bottled ammonia made for aquariums</li>
        <li>A water test for ammonia, nitrite, nitrate and pH, a liquid kit is usually more exact than strips</li>
      </ul>

      <h2 className="mt-8 font-display text-xl">Step by step</h2>
      <ol className="mt-4 space-y-4">
        {GUIDE_STEPS.map((step, index) => (
          <li key={step.key} className="flex gap-4 rounded-2xl bg-panel p-5">
            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand-strong">
              {index + 1}
            </span>
            <div>
              <h3 className="font-medium">{step.title}</h3>
              <p className="text-xs text-muted">{step.when}</p>
              <p className="mt-2 text-sm leading-relaxed">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>

      <h2 className="mt-8 font-display text-xl">Good to know</h2>
      <ul className="mt-2 list-disc space-y-2 pl-5 leading-relaxed">
        <li>Filter material from a healthy tank that is already running brings the bacteria along and can save weeks.</li>
        <li>Rinse filter material in water you took out of the tank, never under the tap. Do not replace all of it at once.</li>
        <li>The bacteria grow slowly in cold water and below about pH 6.5, and more than 5 mg/l of ammonia holds them back.</li>
        <li>
          Are there fish in the tank already? Do not add ammonia. Test every day, and change part of the water whenever ammonia or nitrite is above 0.
        </li>
      </ul>

      <section className="mt-10 rounded-2xl bg-brand-soft p-6">
        <h2 className="font-display text-xl">Let Fishtank follow along</h2>
        <p className="mt-2 text-sm leading-relaxed">
          Write your water tests in the diary of a saved tank and start the guide there. It works out which step you are at and tells you what to do
          next.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {user && (
            <Link to="/my-tanks" className={buttonClasses()}>
              Pick one of my tanks
            </Link>
          )}
          <Button variant={user ? 'secondary' : 'primary'} onClick={build} busy={busy}>
            Build a tank
          </Button>
        </div>
      </section>
      <p className="mt-6 text-xs leading-relaxed text-muted">
        Sources:{' '}
        {[
          ['Seriously Fish', 'https://seriouslyfish.com/cycling-an-aquarium/'],
          ['Practical Fishkeeping', 'https://www.practicalfishkeeping.co.uk/features/how-to-cycle-a-fish-tank-the-complete-guide/'],
          ['University of Florida IFAS on ammonia', 'https://ask.ifas.ufl.edu/publication/FA031'],
        ].map(([name, url], index) => (
          <span key={url}>
            {index > 0 && ', '}
            <a href={url} target="_blank" rel="noreferrer" className="underline hover:text-ink">
              {name}
            </a>
          </span>
        ))}
        . Every tank is different, trust your tests over the calendar.
      </p>
    </article>
  )
}
