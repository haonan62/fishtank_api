import { useState, type FormEvent } from 'react'

import type { Equipment, TankChanges } from '../api/types'
import { Button, Modal, TextField } from './ui'

// more heaters than this is beyond what is sold for home aquariums
const HEATERS_MAX = 4

function heaterText({ heaters, watts }: Equipment['heater']) {
  if (heaters === 0) return 'Not needed'
  if (heaters > HEATERS_MAX) return 'Ask a specialist'
  return heaters === 1 ? `${watts} W` : `${heaters} × ${watts} W`
}

// The filter and heater this tank needs, as advice, from its size, its fish and the room it stands in
export function EquipmentPanel({ equipment, onChange }: { equipment: Equipment; onChange: (changes: TankChanges) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const { filter, heater } = equipment
  const flow = (litres: number) => litres.toLocaleString()

  return (
    <section className="rounded-2xl border border-line bg-surface p-5" aria-labelledby="equipment-title">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="equipment-title" className="font-display text-lg">
          Filter and heater
        </h2>
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
          Change
        </Button>
      </div>
      <dl className="mt-3 space-y-4 text-sm">
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted">Filter</dt>
            <dd className="font-display text-xl tabular-nums">
              {flow(filter.minimum_flow)}–{flow(filter.maximum_flow)} l/h
            </dd>
          </div>
          <p className="mt-1 text-muted">
            {filter.flow === null
              ? 'Have a filter already? Press Change to check it.'
              : `Yours moves ${flow(filter.flow)} l/h, the whole tank ${filter.times_per_hour} times an hour.`}
          </p>
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted">Heater</dt>
            <dd className="font-display text-xl tabular-nums">{heaterText(heater)}</dd>
          </div>
          <p className="mt-1 text-muted">
            {heater.heaters === 0
              ? `A room of ${heater.room_temperature} °C or more is warm enough for these fish.`
              : `Keeps the water at ${heater.water_temperature} °C in a room that cools to ${heater.room_temperature} °C.`}
          </p>
        </div>
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-muted">
        Rules of thumb, the maker's own chart comes first. Fish from still water, such as bettas, like a gentler current.
      </p>
      {editing && <EquipmentDialog equipment={equipment} onClose={() => setEditing(false)} onSave={onChange} />}
    </section>
  )
}

function EquipmentDialog({ equipment, onClose, onSave }: { equipment: Equipment; onClose: () => void; onSave: (changes: TankChanges) => Promise<void> }) {
  const [flow, setFlow] = useState(equipment.filter.flow === null ? '' : String(equipment.filter.flow))
  const [room, setRoom] = useState(String(equipment.heater.room_temperature))
  const [busy, setBusy] = useState(false)
  const flowError = flow !== '' && (Number(flow) < 1 || Number(flow) > 1_000_000) ? 'From 1 to 1,000,000 litres an hour' : undefined
  const roomError = room === '' || Number(room) > 40 ? 'From 0 to 40 °C' : undefined

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (flowError || roomError) return
    setBusy(true)
    await onSave({ filter_flow: flow === '' ? null : Number(flow), room_temperature: Number(room) })
    setBusy(false)
    onClose()
  }

  return (
    <Modal open onClose={onClose} title="Filter and heater">
      <form onSubmit={submit} className="space-y-4">
        <TextField
          label="Flow of your filter (litres an hour)"
          inputMode="numeric"
          value={flow}
          error={flowError}
          hint="It is on the box or the pump, as l/h. Leave it empty when you have none yet."
          onChange={(event) => setFlow(event.target.value.replace(/\D/g, ''))}
        />
        <TextField
          label="Coldest the room gets (°C)"
          inputMode="numeric"
          value={room}
          error={roomError}
          hint="Think of a winter night."
          onChange={(event) => setRoom(event.target.value.replace(/\D/g, ''))}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy} disabled={Boolean(flowError || roomError)}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  )
}
