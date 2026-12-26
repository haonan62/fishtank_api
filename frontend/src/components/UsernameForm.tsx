import { useState, type FormEvent } from 'react'

import { useAuth } from '../auth/AuthContext'
import { Button, TextField } from './ui'

export const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{3,32}$/

// Changes the username of someone who logs in at the login provider, a new user starts with a made up one
export function UsernameForm({ submitLabel, onDone }: { submitLabel: string; onDone: () => void }) {
  const { user, changeUsername } = useAuth()
  const [username, setUsername] = useState(user?.username ?? '')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!USERNAME_PATTERN.test(username)) {
      setError('3 to 32 letters, digits, dots, dashes or underscores')
      return
    }
    setBusy(true)
    setError(undefined)
    try {
      if (username !== user?.username) await changeUsername(username)
      onDone()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <TextField
        label="Username"
        autoComplete="off"
        value={username}
        onChange={(event) => setUsername(event.target.value)}
        error={error}
        hint="Letters, digits, dots, dashes or underscores"
        required
      />
      <Button type="submit" busy={busy}>
        {submitLabel}
      </Button>
    </form>
  )
}
