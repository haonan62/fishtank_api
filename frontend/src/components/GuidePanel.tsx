import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'

import type { Guide } from '../api/types'
import { toLocalInput } from '../lib/diary'
import { GUIDE_STEPS, dayOf } from '../lib/newTank'
import { timeAgo } from '../lib/time'
import { PlusIcon } from './Icons'
import { Button, Modal, TextField } from './ui'

// Where the tank is in the new tank guide, and what to do next
export function GuidePanel({ guide, litres, busy, onAdd, onStop }: { guide: Guide; litres: number; busy: boolean; onAdd: () => void; onStop: () => void }) {
  const at = GUIDE_STEPS.findIndex((step) => step.key === guide.step)
  const step = GUIDE_STEPS[at]!
  const ready = guide.step === 'ready'
  return (
    <section className="border-t border-line pt-5" aria-labelledby="guide-title">
      <p className="flex flex-wrap justify-between gap-2 text-sm text-muted">
        <span>
          New tank guide · day {dayOf(guide.since)} · step {at + 1} of {GUIDE_STEPS.length}
        </span>
        <Link to="/guide" className="text-brand hover:underline">
          See all steps
        </Link>
      </p>
      <ol className="mt-3 flex gap-1.5" aria-hidden>
        {GUIDE_STEPS.map((one, index) => (
          <li key={one.key} className={`h-1.5 flex-1 rounded-full ${index < at || ready ? 'bg-ok' : index === at ? 'bg-brand' : 'bg-surface-2'}`} />
        ))}
      </ol>
      <h2 id="guide-title" className="mt-4 font-display text-xl">
        {ready ? 'Your tank is ready for its first fish' : step.title}
      </h2>
      <p className="mt-2 text-sm leading-relaxed">
        {guide.dosed_at
          ? `You added ammonia ${timeAgo(guide.dosed_at)}. Test ammonia and nitrite 24 hours after adding it: when both are 0, the tank is ready.`
          : step.text}
      </p>
      {guide.step === 'dose' && <p className="mt-2 text-sm text-muted">This tank holds about {Math.round(litres)} litres of water, which the label's dose depends on.</p>}
      {guide.tips.length > 0 && (
        <ul className="mt-4 space-y-2 rounded-xl bg-warn-soft px-4 py-3 text-sm">
          {guide.tips.map((tip) => (
            <li key={tip} className="flex gap-3">
              <span aria-hidden className="font-semibold text-warn">
                !
              </span>
              {tip}.
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        {ready ? (
          <Button busy={busy} onClick={onStop}>
            Finish the guide
          </Button>
        ) : (
          <>
            <Button onClick={onAdd}><PlusIcon /> Add a water test</Button>
            <Button variant="ghost" busy={busy} onClick={onStop}>
              Stop the guide
            </Button>
          </>
        )}
      </div>
    </section>
  )
}

export function StartGuideDialog({ onClose, onStart }: { onClose: () => void; onStart: (since: string | undefined) => Promise<void> }) {
  const [original] = useState(() => toLocalInput(new Date()))
  const [since, setSince] = useState(original)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const time = new Date(since).getTime()
    if (Number.isNaN(time)) return setError('Please pick a date and time')
    if (time > Date.now()) return setError('This is in the future')
    setBusy(true)
    try {
      await onStart(since === original ? undefined : new Date(time).toISOString())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="Start the new tank guide">
      <form onSubmit={submit} noValidate className="space-y-4 text-sm">
        <p>
          A new filter needs four to eight weeks to grow the bacteria that keep fish safe. The guide reads the water tests in this diary and tells
          you what to do next.
        </p>
        <p className="rounded-xl bg-warn-soft px-4 py-3">
          Only for a tank <strong className="font-medium">without living fish</strong>: it has you add ammonia, which harms them. Fish you added
          here as a plan are fine.
        </p>
        <TextField
          label="When did you set up the tank?"
          type="datetime-local"
          max={original}
          value={since}
          onChange={(event) => {
            setSince(event.target.value)
            setError(null)
          }}
          error={error}
          hint="Tests in the diary from then on count."
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Start the guide
          </Button>
        </div>
      </form>
    </Modal>
  )
}
