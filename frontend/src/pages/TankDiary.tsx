import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'

import { ApiError, api } from '../api/client'
import type { Diary, DiaryEntry, DiaryInput, Fishtank, Measure } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { BackIcon, PlusIcon } from '../components/Icons'
import { GuidePanel, StartGuideDialog } from '../components/GuidePanel'
import { useToast } from '../components/Toasts'
import { Button, ConfirmDialog, EmptyState, ErrorNotice, LoadingBlock, Modal, TextField, buttonClasses } from '../components/ui'
import { SchedulePanel } from '../components/WaterChangeSchedule'
import { WaterChart } from '../components/WaterChart'
import { MEASURES, draftOf, formatValue, pointsOf, readDraft, toLocalInput, type DiaryDraft, type DraftErrors } from '../lib/diary'
import { remindersChanged } from '../lib/reminders'
import { timeAgo } from '../lib/time'
import { forgetVisitorTank } from '../lib/visitorTanks'

const ENTRIES_SHOWN = 20
// percent, for a first water change
const USUAL_WATER_CHANGE = 25

// waterChange fills in the percentage of a new entry, for a water change that was due
function EntryDialog({ entry, waterChange, onClose, onSave }: { entry: DiaryEntry | null; waterChange?: number; onClose: () => void; onSave: (input: DiaryInput) => Promise<void> }) {
  const [original] = useState(() => draftOf(entry))
  const [draft, setDraft] = useState<DiaryDraft>(waterChange === undefined ? original : { ...original, water_change: String(waterChange) })
  const [errors, setErrors] = useState<DraftErrors>({})
  const [busy, setBusy] = useState(false)
  const noteId = useId()
  const set = (name: keyof DiaryDraft) => (event: { target: { value: string } }) => {
    setDraft({ ...draft, [name]: event.target.value })
    setErrors({ ...errors, [name]: undefined, form: undefined })
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const { input, errors: found } = readDraft(draft, original)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      await onSave(input)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      const field = reason instanceof ApiError && reason.field && reason.field in draft ? reason.field : 'form'
      setErrors({ [field]: message })
      setBusy(false)
    }
  }

  return (
    <Modal open onClose={onClose} title={entry ? 'Change entry' : 'New diary entry'} width="max-w-lg">
      <form onSubmit={submit} noValidate className="-mx-1 max-h-[75dvh] space-y-4 overflow-y-auto px-1 pb-1">
        <p className="text-sm text-muted">Fill in what you measured or did, and leave the rest empty.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {MEASURES.map(({ key, label, unit }) => (
            <TextField
              key={key}
              label={unit ? `${label} (${unit})` : label}
              inputMode="decimal"
              autoComplete="off"
              value={draft[key]}
              onChange={set(key)}
              error={errors[key]}
            />
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Water changed (%)" inputMode="numeric" autoComplete="off" value={draft.water_change} onChange={set('water_change')} error={errors.water_change} />
          <TextField label="When" type="datetime-local" max={toLocalInput(new Date())} value={draft.logged_at} onChange={set('logged_at')} error={errors.logged_at} />
        </div>
        <div>
          <label htmlFor={noteId} className="mb-1.5 block text-sm font-medium">
            Note
          </label>
          <textarea
            id={noteId}
            rows={3}
            maxLength={1000}
            value={draft.note}
            onChange={set('note')}
            placeholder="New plants, cleaned the filter, the tetras look pale…"
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm placeholder:text-muted/70 focus:border-brand focus:ring-2 focus:ring-brand/25 focus:outline-none"
          />
          {errors.note && <p className="mt-1.5 text-xs text-danger">{errors.note}</p>}
        </div>
        {errors.form && (
          <p role="alert" className="text-sm text-danger">
            {errors.form}
          </p>
        )}
        <div className="sticky -bottom-1 flex justify-end gap-2 bg-surface py-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Save entry
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function EntryRow({ entry, onEdit, onRemove }: { entry: DiaryEntry; onEdit: () => void; onRemove: () => void }) {
  const when = new Date(entry.logged_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  const tests = MEASURES.filter(({ key }) => entry[key] !== null)
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 py-4">
      <div className="min-w-0 flex-1 basis-64">
        <time dateTime={entry.logged_at} className="text-sm font-medium">
          {when}
        </time>
        {(tests.length > 0 || entry.water_change !== null) && (
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {entry.water_change !== null && <span>Changed {entry.water_change}% of the water</span>}
            {tests.map((measure) => (
              <span key={measure.key}>
                <span className="text-muted">{measure.label}</span> {formatValue(measure, entry[measure.key]!)}
              </span>
            ))}
          </p>
        )}
        {entry.note && <p className="mt-1 text-sm break-words whitespace-pre-line text-muted">{entry.note}</p>}
      </div>
      <div className="flex gap-1">
        <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Change the entry of ${when}`}>
          Change
        </Button>
        <Button variant="ghost" size="sm" onClick={onRemove} aria-label={`Remove the entry of ${when}`}>
          Remove
        </Button>
      </div>
    </li>
  )
}

// Water tests, water changes and notes of one saved tank, with what they mean for the fish that live in it
export function TankDiary() {
  const { key = '' } = useParams()
  const { user, ready, openDialog } = useAuth()
  const toast = useToast()

  const [tank, setTank] = useState<Fishtank | null>(null)
  const [diary, setDiary] = useState<Diary | null>(null)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Measure | null>(null)
  const [editing, setEditing] = useState<DiaryEntry | 'new' | 'water change' | null>(null)
  const [removing, setRemoving] = useState<DiaryEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [startingGuide, setStartingGuide] = useState(false)
  const [stoppingGuide, setStoppingGuide] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    setMissing(false)
    try {
      const loaded = await api.getTank(key)
      setDiary(loaded.saved ? await api.getDiary(key) : null)
      setTank(loaded)
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 404) setMissing(true)
      else setError(reason instanceof Error ? reason.message : String(reason))
    }
  }, [key])
  useEffect(() => {
    if (!ready) return
    setTank(null)
    setDiary(null)
    setEditing(null)
    setRemoving(null)
    setStartingGuide(false)
    setStoppingGuide(false)
    load()
  }, [ready, user, load])

  // the measure picked, until its last value is removed
  const latest = diary?.water.find((row) => row.measure === selected) ?? diary?.water[0]
  const shown = latest?.measure ?? null
  const points = useMemo(() => (diary && shown ? pointsOf(diary.entries, shown) : []), [diary, shown])
  const closeEntry = useCallback(() => setEditing(null), [])
  const closeStart = useCallback(() => setStartingGuide(false), [])

  const saveEntry = async (input: DiaryInput) => {
    setDiary(typeof editing === 'object' && editing ? await api.updateDiaryEntry(key, editing.id, input) : await api.addDiaryEntry(key, input))
    setEditing(null)
    remindersChanged()
  }
  const removeEntry = async () => {
    if (!removing) return
    setBusy(true)
    try {
      setDiary(await api.removeDiaryEntry(key, removing.id))
      remindersChanged()
      setRemoving(null)
    } catch (reason) {
      toast({ tone: 'danger', title: 'Could not remove the entry', detail: reason instanceof Error ? reason.message : undefined })
    } finally {
      setBusy(false)
    }
  }
  const schedule = async (days: number | null) => {
    setDiary(days === null ? await api.removeSchedule(key) : await api.setSchedule(key, days))
    remindersChanged()
  }
  const startGuide = async (since: string | undefined) => {
    setDiary(await api.startGuide(key, since))
    remindersChanged()
    setStartingGuide(false)
  }
  const stopGuide = async () => {
    const ready = diary?.guide?.step === 'ready'
    setBusy(true)
    try {
      setDiary(await api.stopGuide(key))
      remindersChanged()
      setStoppingGuide(false)
      if (ready) toast({ tone: 'success', title: 'Your tank is ready', detail: 'Keep testing after each new group of fish.' })
    } catch (reason) {
      toast({ tone: 'danger', title: 'Could not stop the guide', detail: reason instanceof Error ? reason.message : undefined })
    } finally {
      setBusy(false)
    }
  }
  const saveTank = async () => {
    setBusy(true)
    try {
      await api.saveTank(key)
      forgetVisitorTank(key)
      await load()
    } catch (reason) {
      toast({ tone: 'danger', title: 'Could not save the tank', detail: reason instanceof Error ? reason.message : undefined })
    } finally {
      setBusy(false)
    }
  }

  if (missing) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <EmptyState
          title="This diary is not here"
          action={
            user ? (
              <Link to="/my-tanks" className={buttonClasses()}>
                My tanks
              </Link>
            ) : (
              <Button onClick={() => openDialog('login')}>Log in</Button>
            )
          }
        >
          Only the owner of a saved tank can open its diary.
        </EmptyState>
      </div>
    )
  }
  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <ErrorNotice message={error} onRetry={load} />
      </div>
    )
  }
  if (!tank) return <LoadingBlock label="Opening the diary…" />

  const measure = MEASURES.find((candidate) => candidate.key === shown)
  const good = latest?.good ?? null
  const problems = diary?.water.filter((row) => row.problem) ?? []
  const lastChange = diary?.entries.find((entry) => entry.water_change !== null)
  const entries = diary?.entries ?? []

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <Link to={`/tanks/${tank.key}`} className="inline-flex items-center gap-1.5 text-sm text-brand hover:underline">
        <BackIcon /> Back to the tank
      </Link>
      <header className="mt-2 mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-3xl break-words">Diary of {tank.name ?? 'your tank'}</h1>
          {diary && entries.length > 0 && (
            <p className="mt-1 text-sm text-muted">
              {lastChange ? `Last water change ${timeAgo(lastChange.logged_at)}, ${lastChange.water_change}%.` : 'No water change written down yet.'}
            </p>
          )}
          {diary && !diary.guide && (
            <p className="mt-1 text-sm text-muted">
              Setting up a new tank?{' '}
              <button type="button" onClick={() => setStartingGuide(true)} className="font-medium text-brand hover:underline">
                Start the guide
              </button>
            </p>
          )}
        </div>
        {diary && entries.length > 0 && <Button onClick={() => setEditing('new')}><PlusIcon /> Add entry</Button>}
      </header>

      {diary?.guide && (
        <div className="mb-6">
          <GuidePanel
            guide={diary.guide}
            litres={tank.stocking.net_litres}
            busy={busy}
            onAdd={() => setEditing('new')}
            onStop={() => (diary.guide!.step === 'ready' ? stopGuide() : setStoppingGuide(true))}
          />
        </div>
      )}
      {diary && (diary.water_change_schedule || !diary.guide) && (
        <SchedulePanel schedule={diary.water_change_schedule} onSchedule={schedule} onWriteDown={() => setEditing('water change')} />
      )}
      {!diary ? (
        <EmptyState
          title="Save this tank to keep a diary"
          action={
            <Button busy={busy} onClick={user ? saveTank : () => openDialog('register', 'Create an account to keep this tank and its diary.')}>
              {user ? 'Save to my tanks' : 'Sign up to keep it'}
            </Button>
          }
        >
          A tank that is not saved is removed a day after its last change, and its diary would go with it.
        </EmptyState>
      ) : entries.length === 0 ? diary.guide ? null : (
        <EmptyState title="Nothing written down yet" action={<Button onClick={() => setEditing('new')}><PlusIcon /> Add entry</Button>}>
          Write down water tests, water changes and anything you notice. You see how the water changes over time, and get a
          warning when it does not suit your fish.
        </EmptyState>
      ) : (
        <div className="space-y-6">
          {problems.length > 0 && (
            <section className="rounded-xl bg-warn-soft px-5 py-4 text-sm" aria-label="What needs attention">
              <ul className="space-y-2">
                {problems.map((row) => (
                  <li key={row.measure} className="flex gap-3">
                    <span aria-hidden className="font-semibold text-warn">
                      !
                    </span>
                    <span>{row.problem}.</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {measure && points.length > 0 && (
            <section className="border-t border-line pt-5" aria-label="Water over time">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {diary.water.map((row) => {
                  const info = MEASURES.find((candidate) => candidate.key === row.measure)!
                  return (
                    <button
                      key={row.measure}
                      type="button"
                      aria-pressed={row.measure === shown}
                      onClick={() => setSelected(row.measure)}
                      className={`rounded-lg px-3 py-2 text-left ${row.measure === shown ? 'bg-brand-soft' : 'hover:bg-surface-2'}`}
                    >
                      <span className="block text-xs text-muted">{info.label}</span>
                      <span className="block font-medium">{formatValue(info, row.value)}</span>
                      <span className={`block text-xs ${row.problem ? 'text-warn' : 'text-muted'}`}>
                        {row.problem ? '! Needs attention' : timeAgo(row.logged_at)}
                      </span>
                    </button>
                  )
                })}
              </div>
              <h2 className="mt-6 font-display text-lg">
                {measure.label}
                {measure.unit && <span className="font-sans text-sm text-muted"> in {measure.unit}</span>}
              </h2>
              <p className="mt-1 mb-3 text-sm text-muted">
                {good && good.max > 0 ? (
                  <>
                    <span aria-hidden className="mr-2 inline-block size-3 rounded-sm border border-line bg-ok-soft align-[-1px]" />
                    Good for your fish: {good.min === good.max ? '' : `${good.min}–`}
                    {formatValue(measure, good.max)}
                  </>
                ) : diary.guide && shown !== 'temperature' && shown !== 'ph' && shown !== 'hardness' ? (
                  'It goes up and down while the tank gets ready for fish.'
                ) : shown === 'ammonia' || shown === 'nitrite' ? (
                  'Should be 0 while fish live in the tank.'
                ) : tank.fish.length > 0 ? (
                  'No range is good for all your fish.'
                ) : (
                  'Add fish to the tank to see the range they need.'
                )}
              </p>
              <WaterChart measure={measure} points={points} good={good && good.max > 0 ? good : null} />
            </section>
          )}

          <section className="border-y border-line" aria-label="Entries">
            <ol className="divide-y divide-line">
              {(showAll ? entries : entries.slice(0, ENTRIES_SHOWN)).map((entry) => (
                <EntryRow key={entry.id} entry={entry} onEdit={() => setEditing(entry)} onRemove={() => setRemoving(entry)} />
              ))}
            </ol>
            {!showAll && entries.length > ENTRIES_SHOWN && (
              <Button variant="secondary" size="sm" className="my-3" onClick={() => setShowAll(true)}>
                Show all {entries.length} entries
              </Button>
            )}
          </section>
          <p className="px-1 text-xs text-muted">Only you can see this diary, it is not part of a shared or copied tank.</p>
        </div>
      )}

      {editing && (
        <EntryDialog
          entry={typeof editing === 'object' ? editing : null}
          waterChange={editing === 'water change' ? (lastChange?.water_change ?? USUAL_WATER_CHANGE) : undefined}
          onClose={closeEntry}
          onSave={saveEntry}
        />
      )}
      {startingGuide && <StartGuideDialog onClose={closeStart} onStart={startGuide} />}
      <ConfirmDialog
        open={stoppingGuide}
        title="Stop the guide?"
        confirmLabel="Stop the guide"
        busy={busy}
        onConfirm={stopGuide}
        onClose={() => setStoppingGuide(false)}
      >
        Your diary stays, and you can start the guide again later. Without it, the diary warns about any ammonia or nitrite again.
      </ConfirmDialog>
      <ConfirmDialog
        open={removing !== null}
        title="Remove this entry?"
        confirmLabel="Remove entry"
        danger
        busy={busy}
        onConfirm={removeEntry}
        onClose={() => setRemoving(null)}
      >
        {removing && `The entry of ${new Date(removing.logged_at).toLocaleDateString(undefined, { dateStyle: 'medium' })} will be gone for good.`}
      </ConfirmDialog>
    </div>
  )
}
