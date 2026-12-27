import { useEffect, useMemo, useState } from 'react'

import { api } from '../api/client'
import type { Fishtank, OtherSpecies, SpeciesKind, SpeciesWarning, TankSpecies } from '../api/types'
import { KIND_INFO, SPECIES_KINDS, countKinds, matchesSpecies } from '../lib/otherSpecies'
import { CountStepper } from './CountStepper'
import { Row, SCALES, WaterRow } from './FishDetail'
import { SidePanel } from './SidePanel'
import { Badge, Button, Modal, inputClasses } from './ui'

const POSITIONS: Record<NonNullable<OtherSpecies['position']>, string> = {
  foreground: 'In the front',
  midground: 'In the middle',
  background: 'At the back',
  attached: 'Tied to wood or stone, not buried',
  floating: 'Floats on the surface',
}
const SIZE_LABELS: Record<SpeciesKind, string> = { plant: 'Height', shrimp: 'Length', snail: 'Size' }

const capitalised = (text: string) => text[0]!.toUpperCase() + text.slice(1)

export function DifficultyBadge({ species }: { species: OtherSpecies }) {
  const tone = species.difficulty === 'easy' ? 'ok' : species.difficulty === 'medium' ? 'warn' : 'danger'
  return <Badge tone={tone}>{capitalised(species.difficulty)}</Badge>
}

export function SpeciesCard({ species, onOpen }: { species: OtherSpecies; onOpen: (species: OtherSpecies) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(species)}
      className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-brand/50"
    >
      <span className="relative block aspect-[4/3] w-full overflow-hidden bg-surface-2">
        <img src={species.picture.url} alt={`${species.common_name}, ${species.picture.credit}`} loading="lazy" className="size-full object-cover" />
        <span className="absolute right-1.5 bottom-1.5 max-w-[90%] truncate rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white">
          {species.picture.credit}
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-2 p-4">
        <span className="min-w-0">
          <span className="block truncate font-medium group-hover:text-brand-strong">{species.common_name}</span>
          <span className="block truncate text-sm text-muted italic">{species.scientific_name}</span>
        </span>
        <span className="mt-auto flex flex-wrap gap-1.5">
          <DifficultyBadge species={species} />
          {species.light && <Badge>{capitalised(species.light)} light</Badge>}
          <Badge title="Water temperature">
            {species.minimum_temperature}–{species.maximum_temperature} °C
          </Badge>
          <Badge title="pH">
            pH {species.minimum_ph}–{species.maximum_ph}
          </Badge>
        </span>
      </span>
    </button>
  )
}

// the warnings are about the tank it was opened from
export function SpeciesPanel({ species, warnings = [], onClose }: { species: OtherSpecies | null; warnings?: SpeciesWarning[]; onClose: () => void }) {
  if (!species) return null
  const { picture } = species
  return (
    <SidePanel label={species.common_name} onClose={onClose}>
      <article className="space-y-6">
        <figure>
          <div className="overflow-hidden rounded-2xl bg-surface-2">
            <img src={picture.url} alt={`${species.common_name}, ${picture.credit}`} className="aspect-[4/3] w-full object-cover" />
          </div>
          <figcaption className="mt-2 text-xs text-muted">
            Photo: {picture.credit} ·{' '}
            <a href={picture.source_url} target="_blank" rel="noreferrer" className="underline hover:text-ink">
              source
            </a>
          </figcaption>
        </figure>
        <header className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <DifficultyBadge species={species} />
            <Badge>{species.family_name}</Badge>
          </div>
          <h2 className="font-display text-3xl leading-tight">{species.common_name}</h2>
          <p className="text-muted italic">{species.scientific_name}</p>
        </header>
        {warnings.length > 0 && <WarningList warnings={warnings} />}
        {species.note && <p className="text-sm">{species.note}</p>}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">Water it needs</h3>
          <WaterRow label="Temperature" min={species.minimum_temperature} max={species.maximum_temperature} unit=" °C" scale={SCALES.temperature} />
          <WaterRow label="pH" min={species.minimum_ph} max={species.maximum_ph} unit="" scale={SCALES.ph} />
          {species.minimum_water_hardness !== null && species.maximum_water_hardness !== null && (
            <WaterRow label="Hardness" min={species.minimum_water_hardness} max={species.maximum_water_hardness} unit=" dGH" scale={SCALES.hardness} />
          )}
        </section>
        <dl>
          <Row label={SIZE_LABELS[species.kind]}>About {species.size} cm</Row>
          {species.light && <Row label="Light">{capitalised(species.light)}</Row>}
          {species.growth && <Row label="Growth">{capitalised(species.growth)}</Row>}
          {species.position && <Row label="Place">{POSITIONS[species.position]}</Row>}
          <Row label="Compare with">
            <a href={species.reference_url} target="_blank" rel="noreferrer" className="text-brand hover:underline">
              {new URL(species.reference_url).hostname.replace(/^www\./, '')} ↗
            </a>
          </Row>
        </dl>
        <p className="text-xs text-muted">Guides differ on the exact numbers, these are what most of them agree on.</p>
      </article>
    </SidePanel>
  )
}

function WarningList({ warnings }: { warnings: SpeciesWarning[] }) {
  return (
    <ul className="space-y-1 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
      {warnings.map((warning) => (
        <li key={warning.message}>{warning.message}</li>
      ))}
    </ul>
  )
}

function Thumbnail({ species }: { species: OtherSpecies | undefined }) {
  return (
    <span className="block h-10 w-14 shrink-0 overflow-hidden rounded-lg bg-surface-2">
      {species && <img src={species.picture.url} alt="" title={species.picture.credit} loading="lazy" className="size-full object-cover" />}
    </span>
  )
}

function SpeciesPicker({
  tank,
  species,
  busy,
  onCount,
  onClose,
}: {
  tank: Fishtank
  species: OtherSpecies[]
  busy: boolean
  onCount: (key: string, count: number) => void
  onClose: () => void
}) {
  const [kind, setKind] = useState<SpeciesKind>('plant')
  const [search, setSearch] = useState('')
  const [warnings, setWarnings] = useState<Map<string, SpeciesWarning[]>>(new Map())
  const counts = new Map(tank.species.map((entry) => [entry.key, entry.count]))

  // what fits changes with everything else in the tank
  useEffect(() => {
    let cancelled = false
    api
      .fittingSpecies(tank.key)
      .then((fits) => !cancelled && setWarnings(new Map(fits.map((entry) => [entry.key, entry.warnings]))))
      // without the answer every species shows, the tank still says what is wrong once one is in it
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [tank])

  const shown = useMemo(
    () =>
      species
        .filter((entry) => entry.kind === kind && matchesSpecies(entry, search))
        // the ones that do well come first
        .sort(
          (a, b) =>
            Number((warnings.get(a.key) ?? []).length > 0) - Number((warnings.get(b.key) ?? []).length > 0) ||
            a.common_name.localeCompare(b.common_name),
        ),
    [species, kind, search, warnings],
  )

  return (
    <Modal open onClose={onClose} title="Add plants, shrimp or snails" width="max-w-lg">
      <div className="mb-3 flex gap-1.5" role="group" aria-label="What to add">
        {SPECIES_KINDS.map((entry) => (
          <button
            key={entry}
            type="button"
            aria-pressed={kind === entry}
            onClick={() => setKind(entry)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${kind === entry ? 'bg-brand text-on-brand' : 'bg-surface-2 text-muted hover:text-ink'}`}
          >
            {capitalised(KIND_INFO[entry].many)}
          </button>
        ))}
      </div>
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={`Search ${KIND_INFO[kind].many}`}
        aria-label={`Search ${KIND_INFO[kind].many}`}
        className={inputClasses}
      />
      <ul className="-mx-2 mt-3 h-[50dvh] space-y-0.5 overflow-y-auto">
        {shown.map((entry) => {
          const problems = warnings.get(entry.key) ?? []
          const count = counts.get(entry.key) ?? 0
          return (
            <li key={entry.key} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
              <Thumbnail species={entry} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{entry.common_name}</span>
                {problems.length > 0 ? (
                  <span className="block text-xs text-warn">{problems.map((problem) => problem.message).join('. ')}</span>
                ) : (
                  <span className="block text-xs text-muted">
                    {capitalised(entry.difficulty)}
                    {entry.light && ` · ${entry.light} light`} · {entry.minimum_temperature}–{entry.maximum_temperature} °C
                  </span>
                )}
              </span>
              {count > 0 && <span className="text-sm text-muted tabular-nums">× {count}</span>}
              <button
                type="button"
                onClick={() => onCount(entry.key, count + 1)}
                disabled={busy}
                aria-label={`Add one ${entry.common_name}`}
                className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line text-lg leading-none text-brand hover:border-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:text-muted"
              >
                +
              </button>
            </li>
          )
        })}
        {shown.length === 0 && <li className="py-8 text-center text-sm text-muted">Nothing matches.</li>}
      </ul>
      <div className="mt-4 flex justify-end">
        <Button onClick={onClose}>Done</Button>
      </div>
    </Modal>
  )
}

// The plants, shrimp and snails of a tank. They are never refused, each row says what may go wrong for it
// Without onCount it only shows them, e.g. on a shared tank
export function OtherSpeciesList({
  entries,
  species,
  tank,
  busy = false,
  onCount,
}: {
  entries: TankSpecies[]
  species: OtherSpecies[]
  // the tank to pick for
  tank?: Fishtank
  busy?: boolean
  onCount?: (key: string, count: number) => void
}) {
  const [picking, setPicking] = useState(false)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const byKey = useMemo(() => new Map(species.map((entry) => [entry.key, entry])), [species])

  return (
    <section className="rounded-2xl border border-line bg-surface p-5" aria-labelledby="other-species-title">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 id="other-species-title" className="font-display text-lg">
          Plants, shrimp and snails
        </h2>
        {tank && onCount ? (
          <Button variant="secondary" size="sm" onClick={() => setPicking(true)}>
            + Add
          </Button>
        ) : (
          <span className="text-sm text-muted">{countKinds(entries)}</span>
        )}
      </div>
      {entries.length === 0 ? (
        <p className="py-4 text-sm text-muted">None yet. Plants keep the water healthy, shrimp and snails clean up after the fish.</p>
      ) : (
        <ul className="divide-y divide-line">
          {entries.map((entry) => (
            <li key={entry.key} className="flex items-center gap-3 py-2.5">
              <button type="button" onClick={() => setOpenKey(entry.key)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <Thumbnail species={byKey.get(entry.key)} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{entry.common_name}</span>
                  {entry.warnings.map((warning) => (
                    <span key={warning.message} className="block text-xs text-warn">
                      {warning.message}
                    </span>
                  ))}
                </span>
              </button>
              {onCount ? (
                <>
                  <CountStepper name={entry.common_name} count={entry.count} busy={busy} onChange={(count) => onCount(entry.key, count)} />
                  <button
                    type="button"
                    onClick={() => onCount(entry.key, 0)}
                    disabled={busy}
                    aria-label={`Take every ${entry.common_name} out`}
                    title="Take them all out"
                    className="size-8 shrink-0 rounded-full text-lg leading-none text-muted hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                  >
                    ×
                  </button>
                </>
              ) : (
                <span className="text-sm text-muted tabular-nums">× {entry.count}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {picking && tank && onCount && <SpeciesPicker tank={tank} species={species} busy={busy} onCount={onCount} onClose={() => setPicking(false)} />}
      <SpeciesPanel
        species={(openKey && byKey.get(openKey)) || null}
        warnings={entries.find((entry) => entry.key === openKey)?.warnings}
        onClose={() => setOpenKey(null)}
      />
    </section>
  )
}
