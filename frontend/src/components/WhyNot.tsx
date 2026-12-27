import { useEffect, useState } from 'react'

import { api } from '../api/client'
import type { Conflict, Fish, Fishtank } from '../api/types'
import { displayName } from '../lib/fish'
import { similarFish } from '../lib/similarFish'
import { FishArt } from './FishArt'
import { Button, Spinner } from './ui'

// Why a fish cannot join this tank, with every fish in its way, and what would help:
// taking those out, or another fish like it that can join
export function WhyNot({
  tank,
  fish,
  byId,
  candidates,
  busy,
  onMakeRoom,
  onOpen,
}: {
  tank: Fishtank
  fish: Fish
  byId: Map<number, Fish>
  // the fish that can join the tank as it is
  candidates: Fish[]
  busy: boolean
  onMakeRoom: (fish: Fish, removedIds: number[]) => void
  onOpen: (fish: Fish) => void
}) {
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null)
  const [failed, setFailed] = useState(false)
  const species = tank.fish.map((entry) => `${entry.id}x${entry.count}`).join(',')

  useEffect(() => {
    let cancelled = false
    setConflicts(null)
    setFailed(false)
    api
      .conflicts(tank.key, fish.id)
      .then((answer) => !cancelled && setConflicts(answer))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [tank.key, fish.id, species])

  // it could join by now, e.g. after a change in another tab
  if (conflicts?.length === 0) return null

  const nameOf = (conflict: Conflict) => {
    const known = byId.get(conflict.fish_id)
    const entry = tank.fish.find((one) => one.id === conflict.fish_id)
    return known ? displayName(known) : (entry?.common_name ?? entry?.scientific_name ?? 'A fish')
  }
  const ownKind = conflicts?.some((conflict) => conflict.fish_id === fish.id) ?? false
  const total = tank.fish.length
  const alternatives = similarFish(fish, candidates)

  return (
    <section className="mb-6 rounded-2xl border border-line bg-surface p-5" aria-labelledby="why-not-title">
      <h2 id="why-not-title" className="font-display text-lg">
        {ownKind ? 'Why not another one?' : 'Why not in this tank?'}
      </h2>
      {failed ? (
        <p className="mt-2 text-sm text-muted">The reasons could not be loaded, please try again.</p>
      ) : conflicts === null ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-muted" role="status">
          <Spinner small /> Checking every fish in the tank…
        </p>
      ) : (
        <>
          {!ownKind && total > 1 && (
            <p className="mt-1 text-sm text-muted">
              It does not fit with {conflicts.length === total ? `any of the ${total}` : `${conflicts.length} of the ${total}`} species in this tank.
            </p>
          )}
          <ul className="mt-3 space-y-3">
            {conflicts.map((conflict) => (
              <li key={conflict.fish_id} className="rounded-xl bg-danger-soft px-4 py-3 text-sm">
                <p className="font-medium">
                  {nameOf(conflict)} <span className="font-normal text-muted">× {conflict.count}</span>
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {conflict.reasons.map((reason) => (
                    <li key={reason.kind}>{reason.message}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>

          {!ownKind && (
            <>
              <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">Make room for it</h3>
              <p className="mt-1 text-sm">
                It can join once {conflicts.map((conflict) => `${nameOf(conflict)}`).join(', ')} {conflicts.length === 1 ? 'is' : 'are'} out.
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-2"
                busy={busy}
                onClick={() => onMakeRoom(fish, conflicts.flatMap((conflict) => Array<number>(conflict.count).fill(conflict.fish_id)))}
              >
                Swap {conflicts.length === 1 ? 'it' : 'them'} for this fish
              </Button>
            </>
          )}
          {alternatives.length > 0 && (
            <>
              <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">Similar fish that can join</h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {alternatives.map((other) => (
                  <li key={other.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(other)}
                      className="flex w-full items-center gap-3 rounded-xl border border-line px-2 py-2 text-left text-sm hover:border-brand hover:bg-brand-soft"
                    >
                      <span className="flex h-9 w-12 shrink-0 items-center justify-center rounded-lg bg-surface-2">
                        <FishArt fish={other} className="w-10" />
                      </span>
                      <span className="min-w-0 truncate">{displayName(other)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
