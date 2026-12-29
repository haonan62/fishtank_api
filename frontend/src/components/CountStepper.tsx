import { useEffect, useState } from 'react'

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
    <div className="flex items-center">
      <button
        type="button"
        onClick={() => onChange(count - 1)}
        disabled={busy}
        aria-label={`One ${name} less`}
        className="size-9 rounded-full bg-brand-soft text-lg leading-none hover:brightness-95 disabled:opacity-50"
      >
        −
      </button>
      <input
        value={draft}
        inputMode="numeric"
        onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
        onBlur={commit}
        onKeyDown={(event) => event.key === 'Enter' && (event.target as HTMLInputElement).blur()}
        aria-label={`Number of ${name}`}
        className="h-8 w-10 bg-transparent text-center text-sm tabular-nums rounded-md"
      />
      <button
        type="button"
        onClick={() => onChange(count + 1)}
        disabled={busy || !canAdd || count >= COUNT_MAX}
        aria-label={`One more ${name}`}
        className="size-9 rounded-full bg-brand-soft text-lg leading-none hover:brightness-95 disabled:opacity-50"
      >
        +
      </button>
    </div>
  )
}
