import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'

import { ApiError, api } from '../api/client'
import type { Compatibility, Fish, Fishtank, Suggestions, TankChanges } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { PlusIcon } from '../components/Icons'
import { Aquarium } from '../components/Aquarium'
import { ShareDialog, skippedDetail } from '../components/ShareTank'
import { EquipmentPanel } from '../components/EquipmentPanel'
import { StockingPanel } from '../components/StockingPanel'
import { FishArt } from '../components/FishArt'
import { FishPanel } from '../components/FishDetail'
import { OtherSpeciesList } from '../components/OtherSpecies'
import {
  CompanionPanel,
  FishPicker,
  ResidentList,
  SizeDialog,
  TankName,
  VisitorBanner,
  WaterPanel,
  type Resident,
} from '../components/TankParts'
import { useToast } from '../components/Toasts'
import { WaterChangeBadge } from '../components/WaterChangeSchedule'
import { WhyNot } from '../components/WhyNot'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorNotice, LoadingBlock, buttonClasses } from '../components/ui'
import { useCatalogue } from '../lib/catalogue'
import { alarmTitle, displayName } from '../lib/fish'
import { countKinds, useOtherSpecies } from '../lib/otherSpecies'
import { useMediaQuery } from '../lib/useMediaQuery'
import { remindersChanged } from '../lib/reminders'
import { forgetVisitorTank, rememberVisitorTank, setLastTankKey } from '../lib/visitorTanks'
import { useBuildTank } from './Home'

// how many companions to suggest, and how many once the user asks to see more (the most the api answers)
const FEW_SUGGESTIONS = 12
const MORE_SUGGESTIONS = 50

// A fish drops where the pointer is: a row of the list is so wide that it would still overlap the tank most.
// Dragging with the keyboard has no pointer
const underPointer: CollisionDetection = (args) => (args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args))

function TankDropZone({ children, alarm }: { children: ReactNode; alarm: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'tank' })
  return (
    <div ref={setNodeRef} className="relative">
      {/* a new key restarts the shake each time a fish is refused */}
      <div key={alarm} className={alarm ? 'animate-shake' : ''}>
        {children}
      </div>
      {isOver && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl border-4 border-dashed border-white/80 bg-white/10">
          <span className="rounded-full bg-ink/70 px-4 py-2 text-sm font-medium text-white">Drop to add</span>
        </div>
      )}
    </div>
  )
}

export function TankWorkspace() {
  const { key = '' } = useParams()
  const { user, openDialog } = useAuth()
  const { fish: catalogue, byId, lookup } = useCatalogue()
  const { species: allSpecies, byKey } = useOtherSpecies()
  const toast = useToast()
  const navigate = useNavigate()
  const { build, busy: building } = useBuildTank()

  const [tank, setTank] = useState<Fishtank | null>(null)
  const [missing, setMissing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [compatibility, setCompatibility] = useState<Compatibility | null>(null)
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [alarm, setAlarm] = useState(0)
  const [openFish, setOpenFish] = useState<Fish | null>(null)
  const [dragging, setDragging] = useState<Fish | null>(null)
  const [editingSize, setEditingSize] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null)
  const [suggesting, setSuggesting] = useState(false)
  const [moreSuggestions, setMoreSuggestions] = useState(false)
  // the search can take a second or two, only the answer to the latest request is shown
  const suggestionRequest = useRef(0)
  // one picker at a time, two would register the same drag targets
  const wide = useMediaQuery('(min-width: 1024px)')

  const refreshCompatibility = useCallback(async () => {
    setChecking(true)
    try {
      setCompatibility(await api.compatible(key))
    } catch {
      // without the answer every fish stays selectable, the api still checks each add
    } finally {
      setChecking(false)
    }
  }, [key])

  const refreshSuggestions = useCallback(async () => {
    const request = ++suggestionRequest.current
    setSuggesting(true)
    try {
      const answer = await api.suggestions(key, moreSuggestions ? MORE_SUGGESTIONS : FEW_SUGGESTIONS)
      if (request === suggestionRequest.current) setSuggestions(answer)
    } catch {
      // the panel says there is nothing to suggest, adding fish one by one still works
      if (request === suggestionRequest.current) setSuggestions(null)
    } finally {
      if (request === suggestionRequest.current) setSuggesting(false)
    }
  }, [key, moreSuggestions])

  useEffect(() => {
    setTank(null)
    setSuggestions(null)
    setMissing(false)
    setLoadError(null)
    api
      .getTank(key)
      .then((loaded) => {
        setTank(loaded)
        setLastTankKey(loaded.key)
        if (!loaded.saved && !user) rememberVisitorTank(loaded.key)
        refreshCompatibility()
      })
      .catch((reason) => {
        if (reason instanceof ApiError && reason.status === 404) {
          setMissing(true)
          forgetVisitorTank(key)
        } else setLoadError(reason instanceof Error ? reason.message : String(reason))
      })
  }, [key, user, refreshCompatibility])

  // fish retired since they were added are not in the catalogue, they are looked up one by one
  useEffect(() => {
    tank?.fish.filter((entry) => !byId.has(entry.id)).forEach((entry) => lookup(entry.id))
  }, [tank, byId, lookup])

  // the suggestions only depend on which species live in the tank, they are asked again whenever that changes
  const species = tank ? `${tank.key}:${tank.fish.map((entry) => entry.id).join(',')}` : null
  useEffect(() => {
    if (species !== null) refreshSuggestions()
  }, [species, refreshSuggestions])

  const residents: Resident[] = useMemo(
    () =>
      (tank?.fish ?? []).flatMap((entry) => {
        const fish = byId.get(entry.id)
        return fish ? [{ fish, count: entry.count }] : []
      }),
    [tank, byId],
  )

  const others = useMemo(
    () =>
      (tank?.species ?? []).flatMap((entry) => {
        const species = byKey.get(entry.key)
        return species ? [{ species, count: entry.count }] : []
      }),
    [tank, byKey],
  )
  const animals = useMemo(() => others.flatMap(({ species }) => (species.kind === 'plant' ? [] : [species])), [others])

  const incompatible = useMemo(
    () => new Map((compatibility?.incompatible ?? []).map((entry) => [entry.id, entry.reason])),
    [compatibility],
  )

  // every change to the fish, so it can be undone, most recent last
  const [history, setHistory] = useState<{ action: 'add' | 'remove'; ids: number[] }[]>([])
  useEffect(() => setHistory([]), [key])

  // answers whether the tank changed
  const change = async (action: 'add' | 'remove', ids: number[], undoing = false) => {
    if (!tank || ids.length === 0) return false
    setBusy(true)
    try {
      const updated = action === 'add' ? await api.addFish(tank.key, ids) : await api.removeFish(tank.key, ids)
      setTank(updated)
      refreshCompatibility()
      if (undoing) setHistory((current) => current.slice(0, -1))
      else setHistory((current) => [...current.slice(-49), { action, ids }])
      return true
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      const refused = reason instanceof ApiError && (reason.status === 422 || reason.status === 409)
      if (refused) setAlarm((current) => current + 1)
      toast({ tone: 'danger', title: refused ? alarmTitle(message, byId.get(ids[0]!)) : 'Something went wrong', detail: message })
      return false
    } finally {
      setBusy(false)
    }
  }

  // takes the fish out that keep another one from joining, and adds that one
  const makeRoom = async (fish: Fish, removedIds: number[]) => {
    if ((await change('remove', removedIds)) && (await change('add', [fish.id]))) {
      setOpenFish(null)
      toast({ tone: 'success', title: `${displayName(fish)} joined the tank`, detail: 'Press Undo twice to bring the others back.' })
    }
  }

  // undoing an add takes the same fish out, undoing a removal puts them back, they lived together before
  const undo = () => {
    const last = history[history.length - 1]
    if (last && !busy) change(last.action === 'add' ? 'remove' : 'add', last.ids, true)
  }
  const lastChange = history[history.length - 1]
  const undoLabel = lastChange
    ? `Undo: ${lastChange.action === 'add' ? 'added' : 'took out'} ${lastChange.ids.length} ${
        byId.get(lastChange.ids[0]!) ? displayName(byId.get(lastChange.ids[0]!)!) : 'fish'
      }`
    : 'Nothing to undo'

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z' && !typing) {
        event.preventDefault()
        undo()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const [sharing, setSharing] = useState(false)
  const [copying, setCopying] = useState(false)
  const copy = async () => {
    if (!tank) return
    setCopying(true)
    try {
      const { fishtank: copied, skipped } = await api.copyTank(tank.key)
      if (!copied.saved) rememberVisitorTank(copied.key)
      toast({ tone: 'success', title: 'Copied, this is your new tank', detail: skippedDetail(skipped) })
      navigate(`/tanks/${copied.key}`)
    } catch (reason) {
      toast({ tone: 'danger', title: 'Could not copy the tank', detail: reason instanceof Error ? reason.message : undefined })
    } finally {
      setCopying(false)
    }
  }

  const addOne = (fish: Fish) => change('add', [fish.id])
  const setCount = (fish: Fish, count: number) => {
    const current = tank?.fish.find((entry) => entry.id === fish.id)?.count ?? 0
    const difference = count - current
    if (difference > 0) change('add', Array(difference).fill(fish.id))
    else if (difference < 0) change('remove', Array(-difference).fill(fish.id))
  }

  // plants, shrimp and snails are never refused, the answer says what may go wrong for them
  const setSpeciesCount = async (speciesKey: string, count: number) => {
    if (!tank) return
    setBusy(true)
    try {
      setTank(await api.setSpecies(tank.key, speciesKey, count))
    } catch (reason) {
      toast({ tone: 'danger', title: 'Could not change the tank', detail: reason instanceof Error ? reason.message : undefined })
    } finally {
      setBusy(false)
    }
  }

  const update = async (changes: TankChanges) => {
    if (!tank) return
    try {
      setTank(await api.updateTank(tank.key, changes))
    } catch (reason) {
      toast({ tone: 'danger', title: 'Could not change the tank', detail: reason instanceof Error ? reason.message : undefined })
    }
  }

  const save = async () => {
    if (!tank) return
    try {
      setTank(await api.saveTank(tank.key))
      forgetVisitorTank(tank.key)
      toast({ tone: 'success', title: 'Saved to your tanks' })
    } catch (reason) {
      toast({ tone: 'danger', title: 'Could not save the tank', detail: reason instanceof Error ? reason.message : undefined })
    }
  }

  const remove = async () => {
    if (!tank) return
    setBusy(true)
    try {
      await api.deleteTank(tank.key)
      remindersChanged()
      forgetVisitorTank(tank.key)
      toast({ tone: 'info', title: `${tank.name ?? 'The tank'} was removed` })
      navigate('/my-tanks')
    } catch (reason) {
      toast({ tone: 'danger', title: 'Could not remove the tank', detail: reason instanceof Error ? reason.message : undefined })
      setBusy(false)
    }
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  )
  const onDragStart = (event: DragStartEvent) => setDragging(byId.get(event.active.data.current?.fishId) ?? null)
  const onDragEnd = (event: DragEndEvent) => {
    setDragging(null)
    const fishId = event.active.data.current?.fishId as number | undefined
    const from = event.active.data.current?.from
    if (fishId === undefined) return
    if (from === 'picker' && event.over?.id === 'tank') change('add', [fishId])
    if (from === 'tank' && event.over?.id === 'picker') change('remove', [fishId])
  }

  if (missing) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <EmptyState
          title="This tank is not here anymore"
          action={
            <Button onClick={build} busy={building}>
              Build a new tank
            </Button>
          }
        >
          A tank built without an account is removed a day after its last change, and a saved tank can only be opened by its
          owner.
        </EmptyState>
      </div>
    )
  }
  if (loadError) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <ErrorNotice message={loadError} onRetry={() => navigate(0)} />
      </div>
    )
  }
  if (!tank) return <LoadingBlock label="Filling the tank…" />

  const picker = (
    <FishPicker
      fish={catalogue}
      incompatible={incompatible}
      checking={checking}
      busy={busy}
      canDrag={wide}
      onAdd={addOne}
      onOpen={setOpenFish}
    />
  )

  return (
    <DndContext sensors={sensors} collisionDetection={underPointer} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <TankName tank={tank} onRename={(name) => update({ name })} />
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              <button type="button" onClick={() => setEditingSize(true)} className="hover:text-ink hover:underline" title="Change the size">
                {tank.size.length} × {tank.size.width} × {tank.size.height} cm
              </button>
              <span>{tank.saved ? 'Saved' : 'Not saved'}</span>
              {tank.cycling_since && (
                <Link to={`/tanks/${tank.key}/diary`}>
                  <Badge tone="brand">Getting ready for fish</Badge>
                </Link>
              )}
              <Link to={`/tanks/${tank.key}/diary`} className="empty:hidden">
                <WaterChangeBadge schedule={tank.water_change_schedule} />
              </Link>
            </div>
          </div>
          <div className="-mx-2.5 flex flex-wrap">
            <Button variant="ghost" size="sm" className="max-sm:px-2.5" disabled={!lastChange || busy} onClick={undo} title={`${undoLabel} (Ctrl+Z)`} aria-label={undoLabel}>
              Undo
            </Button>
            <Link to={`/tanks/${tank.key}/diary`} className={`${buttonClasses('ghost', 'sm')} max-sm:px-2.5`}>
              Diary
            </Link>
            <Button variant="ghost" size="sm" className="max-sm:px-2.5" onClick={() => setSharing(true)}>
              {tank.share_token ? 'Shared' : 'Share'}
            </Button>
            <Button variant="ghost" size="sm" className="max-sm:px-2.5" busy={copying} onClick={copy}>
              Copy
            </Button>
            <Button variant="ghost" size="sm" className="max-sm:px-2.5" onClick={() => setConfirmingDelete(true)}>
              Remove
            </Button>
          </div>
        </div>

        <div className="mb-5">
          <VisitorBanner tank={tank} loggedIn={user !== null} onSave={save} onSignUp={() => openDialog('register', 'Create an account to keep this tank.')} />
        </div>

        <div className="grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_300px]">
          {/* the picker is a column on wide screens and a sheet on phones */}
          {wide && <aside className="sticky top-20 h-[calc(100dvh-12rem)] min-h-[32rem] lg:row-span-2 xl:row-span-1">{picker}</aside>}

          <div className="min-w-0 space-y-8">
            <TankDropZone alarm={alarm}>
              <Aquarium
                entries={residents}
                others={others}
                className="h-[22rem] sm:h-[28rem]"
                overlay={
                  residents.length === 0 && (
                    <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
                      <p className="max-w-xs rounded-xl bg-surface px-5 py-4 text-sm text-ink">
                        {wide ? (
                          <>
                            Drag a fish here, or press <strong>+</strong> next to it.
                          </>
                        ) : (
                          <>
                            Press <strong>Add fish</strong> to pick your first fish.
                          </>
                        )}
                      </p>
                    </div>
                  )
                }
              />
            </TankDropZone>
            <Button className="w-full lg:hidden" onClick={() => setPickerOpen(true)}>
              <PlusIcon /> Add fish
            </Button>
            <ResidentList residents={residents} busy={busy} onCount={setCount} onOpen={setOpenFish} />
            <OtherSpeciesList entries={tank.species} species={allSpecies} tank={tank} busy={busy} onCount={setSpeciesCount} />
          </div>

          {/* not sticky, the suggestions can make it taller than the screen */}
          <aside className="space-y-8 xl:[&>*:first-child]:border-0 xl:[&>*:first-child]:pt-0 lg:col-start-2 xl:col-start-3 xl:row-start-1 xl:self-start">
            <StockingPanel
              tank={tank}
              byId={byId}
              busy={busy}
              onAddFish={(fish, count) => change('add', Array(count).fill(fish.id))}
              onResize={() => setEditingSize(true)}
            />
            <WaterPanel residents={residents} others={animals} />
            <EquipmentPanel equipment={tank.equipment} onChange={update} />
            <CompanionPanel
              suggestions={suggestions}
              byId={byId}
              checking={suggesting}
              busy={busy}
              expanded={moreSuggestions}
              onExpand={setMoreSuggestions}
              onAdd={addOne}
              onAddAll={(companions) => change('add', companions.map((fish) => fish.id))}
              onOpen={setOpenFish}
            />
          </aside>
        </div>
      </div>

      {pickerOpen && !wide && (
        <div className="animate-fade-in fixed inset-0 z-30 flex flex-col justify-end bg-black/30" onMouseDown={(event) => event.target === event.currentTarget && setPickerOpen(false)}>
          <div className="animate-rise-in flex h-[80dvh] flex-col rounded-t-2xl bg-surface p-4 shadow-[var(--shadow-pop)]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-lg">Add fish</h2>
              <Button variant="ghost" size="sm" onClick={() => setPickerOpen(false)}>
                Done
              </Button>
            </div>
            <div className="min-h-0 flex-1">{picker}</div>
          </div>
        </div>
      )}

      <DragOverlay dropAnimation={{ duration: 220, easing: 'ease-out' }}>
        {dragging && (
          <div className="flex items-center gap-2 rounded-full bg-surface py-1 pr-4 pl-1 shadow-[var(--shadow-pop)]">
            <span className="flex h-9 w-12 items-center justify-center rounded-full bg-surface-2">
              <FishArt fish={dragging} className="w-10" />
            </span>
            <span className="text-sm font-medium">{displayName(dragging)}</span>
          </div>
        )}
      </DragOverlay>

      <FishPanel fish={openFish} onClose={() => setOpenFish(null)}>
        {openFish && incompatible.has(openFish.id) && (
          <WhyNot
            tank={tank}
            fish={openFish}
            byId={byId}
            candidates={catalogue.filter((entry) => !incompatible.has(entry.id))}
            busy={busy}
            onMakeRoom={makeRoom}
            onOpen={setOpenFish}
          />
        )}
      </FishPanel>
      {editingSize && <SizeDialog size={tank.size} onClose={() => setEditingSize(false)} onSave={(size) => update({ size })} />}
      {sharing && <ShareDialog tank={tank} onClose={() => setSharing(false)} onChange={setTank} />}
      <ConfirmDialog
        open={confirmingDelete}
        title="Remove this tank?"
        confirmLabel="Remove tank"
        danger
        busy={busy}
        onConfirm={remove}
        onClose={() => setConfirmingDelete(false)}
      >
        {tank.name ?? 'This tank'} and its {tank.fish.reduce((total, entry) => total + entry.count, 0)} fish
        {tank.species.length > 0 && `, ${countKinds(tank.species)}`}
        {tank.saved && ' and its diary'} will be gone for good.
      </ConfirmDialog>
    </DndContext>
  )
}
