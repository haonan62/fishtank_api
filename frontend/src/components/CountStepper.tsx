import { useEffect, useState } from 'react'
import { MinusIcon, PlusIcon } from './Icons'

const COUNT_MAX = 500

export function CountStepper({
  name,
  count,
  busy,
  canAdd = true,
  onChange,
}: {
  name: string
  count: number
  busy: boolean
  canAdd?: boolean
  onChange: (count: number) => void
}) {
  const [draft, setDraft] = useState(String(count))
  useEffect(() => setDraft(String(count)), [count])

  // typing a number changes the tank in one go, all of the new ones are checked together
  const commit = () => {
    const typed = Math.round(Number(draft))
    if (!Number.isFinite(typed) || typed < 0 || typed === count) setDraft(String(count))
    else onChange(Math.min(typed, COUNT_MAX))
  }

  return (
    <div className="flex items-center text-muted">
      <button
        type="button"
        onClick={() => onChange(count - 1)}
        disabled={busy}
        aria-label={`One ${name} less`}
        className="flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-surface-2 disabled:opacity-50"
      >
        <MinusIcon className="size-3.5" />
      </button>
      <input
        value={draft}
        inputMode="numeric"
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
        onBlur={commit}
        onKeyDown={(event) => event.key === 'Enter' && (event.target as HTMLInputElement).blur()}
        aria-label={`Number of ${name}`}
        className="h-8 w-9 bg-transparent text-ink text-center text-sm tabular-nums focus:outline-none"
      />
      <button
        type="button"
        onClick={() => onChange(count + 1)}
        disabled={busy || !canAdd || count >= COUNT_MAX}
        aria-label={`One more ${name}`}
        className="flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-surface-2 disabled:opacity-50"
      >
        <PlusIcon className="size-3.5" />
      </button>
    </div>
  )
}
