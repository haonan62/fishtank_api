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
    <div className="mx-auto max-w-7xl px-4 sm:px-6">
      <section className="py-12 text-center sm:py-20">
        <h1 className="mx-auto max-w-3xl font-display text-balance text-4xl leading-[1.1] sm:text-6xl">Find out which fish can share a tank</h1>
        <p className="mx-auto mt-6 max-w-xl text-lg text-muted">
          Put fish in a virtual tank. Fishtank checks the water they need and their temperament, and tells you when two would not get along.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button onClick={build} busy={busy} className="h-12 px-6 text-base">
            Build a tank
          </Button>
          <Link to="/fish" className={`${buttonClasses('ghost')} h-12 px-6 text-base`}>
            Browse {fish.length ? fish.length.toLocaleString() : ''} fish
          </Link>
        </div>
        <Aquarium entries={showcase} className="mt-14 h-72 sm:h-[26rem]" decorative />
        <p className="mt-8 text-sm text-muted">
          No account needed. Is it your first tank?{' '}
          <Link to="/guide" className="whitespace-nowrap text-brand hover:underline">
            Read how to start
          </Link>
        </p>
      </section>
    </div>
  )
}
