import { useState, type FormEvent } from 'react'

import type { WaterChangeSchedule } from '../api/types'
import { daysUntil, dueText } from '../lib/reminders'
import { Badge, Button, Modal, TextField } from './ui'

const PRESETS = [
  { days: 7, label: 'Every week' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 30, label: 'Every month' },
]
const DAYS_MAX = 90

const every = (days: number) => (days === 1 ? 'every day' : days === 7 ? 'every week' : days % 7 === 0 ? `every ${days / 7} weeks` : `every ${days} days`)

// "Water change due", only while there is something to do
export function WaterChangeBadge({ schedule }: { schedule: WaterChangeSchedule | null }) {
  if (!schedule?.due_at) return null
  const days = daysUntil(schedule.due_at)
  if (days > 0) return null
  return <Badge tone="warn">Water change {dueText(days)}</Badge>
}

// In the diary: when the next water change is due, and how often to be reminded
export function SchedulePanel({
  schedule,
  onSchedule,
  onWriteDown,
}: {
  schedule: WaterChangeSchedule | null
  // null stops the reminders
  onSchedule: (days: number | null) => Promise<void>
  onWriteDown: () => void
}) {
  const [editing, setEditing] = useState(false)
  const days = schedule?.due_at ? daysUntil(schedule.due_at) : null
  const due = days !== null && days <= 0

  return (
    <section
      aria-label="Water change reminders"
      className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-5 py-3 text-sm ${due ? 'border-transparent bg-warn-soft' : 'border-line bg-surface'}`}
    >
      <p>
        {!schedule ? (
          'Get reminded on Fishtank when it is time to change some water.'
        ) : days === null ? (
          <>Water changes {every(schedule.days)}. Reminders start once the tank is ready for fish.</>
        ) : (
          <>
            <strong className="font-medium">Water change {dueText(days)}</strong>
            <span className="text-muted"> · {every(schedule.days)}</span>
          </>
        )}
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
          {schedule ? 'Change schedule' : 'Remind me'}
        </Button>
        {due && (
          <Button size="sm" onClick={onWriteDown}>
            Write it down
          </Button>
        )}
      </div>
      {editing && <ScheduleDialog schedule={schedule} onSchedule={onSchedule} onClose={() => setEditing(false)} />}
    </section>
  )
}

function ScheduleDialog({
  schedule,
  onSchedule,
  onClose,
}: {
  schedule: WaterChangeSchedule | null
  onSchedule: (days: number | null) => Promise<void>
  onClose: () => void
}) {
  const [draft, setDraft] = useState(String(schedule?.days ?? 7))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (days: number | null) => {
    setBusy(true)
    try {
      await onSchedule(days)
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      setBusy(false)
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const days = Number(draft)
    if (!Number.isInteger(days) || days < 1 || days > DAYS_MAX) setError(`A whole number from 1 to ${DAYS_MAX}`)
    else save(days)
  }

  return (
    <Modal open onClose={onClose} title="Water change reminders">
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-sm text-muted">
          Many keepers change about a quarter of the water every week or two. The next one counts from the last water change in the diary.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset.days}
              type="button"
              aria-pressed={draft === String(preset.days)}
              onClick={() => {
                setDraft(String(preset.days))
                setError(null)
              }}
              className={`rounded-full px-3 py-1.5 text-sm font-medium ${draft === String(preset.days) ? 'bg-brand text-on-brand' : 'bg-surface-2 text-muted hover:text-ink'}`}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <TextField
          label="Days between water changes"
          inputMode="numeric"
          autoComplete="off"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value.replace(/\D/g, ''))
            setError(null)
          }}
          error={error}
        />
        <div className="flex flex-wrap justify-end gap-2">
          {schedule && (
            <Button variant="ghost" className="mr-auto" disabled={busy} onClick={() => save(null)}>
              Stop reminders
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  )
}
