import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { api } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { Aquarium } from '../components/Aquarium'
import { useToast } from '../components/Toasts'
import { Button, buttonClasses } from '../components/ui'
import { useCatalogue } from '../lib/catalogue'
import { rememberVisitorTank, setLastTankKey } from '../lib/visitorTanks'

// a few well known, peaceful fish swim in the picture on the home page
const SHOWCASE = ['Corydoras adolfoi', 'Paracheirodon innesi', 'Pterophyllum scalare', 'Trichogaster leeri', 'Otocinclus affinis']

export function useBuildTank() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const build = async () => {
    setBusy(true)
    try {
      const tank = await api.createTank()
      if (!user) rememberVisitorTank(tank.key)
      setLastTankKey(tank.key)
      navigate(`/tanks/${tank.key}`)
    } catch (reason) {
      toast({ tone: 'danger', title: 'Could not create a tank', detail: reason instanceof Error ? reason.message : undefined })
    } finally {
      setBusy(false)
    }
  }
  return { build, busy }
}

export function Home() {
  const { build, busy } = useBuildTank()
  const { fish } = useCatalogue()
  const showcase = fish.filter((entry) => SHOWCASE.includes(entry.scientific_name)).map((entry) => ({ fish: entry, count: 3 }))

  return (
    <div className="mx-auto max-w-[90rem] px-4 sm:px-8">
      <section className="flex flex-wrap items-end justify-between gap-x-12 gap-y-8 pt-3 pb-10 md:pt-14">
        <div className="max-w-2xl">
          <h1 className="font-display text-[2.6rem] leading-[1.1] tracking-tight text-balance sm:text-6xl">Find out which fish can share a tank</h1>
          <p className="mt-5 max-w-xl text-lg text-muted">
            Put fish in a virtual tank. Fishtank checks the water they need and their temperament, and tells you when two would not
            get along.
          </p>
        </div>
        <div>
          <div className="flex flex-wrap gap-3">
            <Button onClick={build} busy={busy} className="h-14 px-8 text-base">
              Build a tank
            </Button>
            <Link to="/fish" className={`${buttonClasses('secondary')} h-14 px-8 text-base`}>
              Browse {fish.length ? fish.length.toLocaleString() : ''} fish
            </Link>
          </div>
          <p className="mt-4 text-sm text-muted">No account needed. Sign up any time to keep your tanks.</p>
        </div>
      </section>

      <Aquarium entries={showcase} className="h-72 sm:h-[28rem]" decorative />

      <section className="flex flex-wrap items-center justify-between gap-4 py-10">
        <p className="max-w-xl">
          <span className="text-xl">Your first tank?</span>
          <br />
          <span className="text-muted">Get the water ready before the fish arrive. The guide follows your water tests, step by step.</span>
        </p>
        <Link to="/guide" className={buttonClasses('ghost')}>
          How to start a new tank
        </Link>
      </section>
    </div>
  )
}
