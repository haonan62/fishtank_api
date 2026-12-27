import { useEffect, useState } from 'react'

import { api } from '../api/client'
import type { Reminder } from '../api/types'
import { useAuth } from '../auth/AuthContext'

const CHANGED = 'fishtank:reminders-changed'
const CHECK_EVERY = 60 * 60 * 1000

// Whole days until it is due where this person lives, 0 today, negative when overdue
// A change due tonight counts from the morning, nobody plans it to the minute
export function daysUntil(dueAt: string, now = new Date()) {
  const due = new Date(dueAt)
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.round((day(due) - day(now)) / 86_400_000)
}

export function dueText(days: number) {
  if (days === 0) return 'due today'
  if (days === 1) return 'due tomorrow'
  if (days > 1) return `due in ${days} days`
  return `${-days} day${days === -1 ? '' : 's'} overdue`
}

// call it after anything that can move a water change
export function remindersChanged() {
  window.dispatchEvent(new Event(CHANGED))
}

// How many of this person's tanks are due for a water change
export function useDueCount() {
  const { user } = useAuth()
  const [reminders, setReminders] = useState<Reminder[]>([])

  useEffect(() => {
    if (!user) {
      setReminders([])
      return
    }
    let cancelled = false
    const load = () => {
      api
        .listReminders()
        .then((loaded) => !cancelled && setReminders(loaded))
        // the header works without it, the tanks themselves say it too
        .catch(() => undefined)
    }
    load()
    // an open tab notices the next day
    const timer = window.setInterval(load, CHECK_EVERY)
    window.addEventListener(CHANGED, load)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener(CHANGED, load)
    }
  }, [user])

  return reminders.filter((reminder) => daysUntil(reminder.due_at) <= 0).length
}
