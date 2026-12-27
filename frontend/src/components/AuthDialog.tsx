import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'

import { ApiError, api } from '../api/client'
import type { Fishtank } from '../api/types'
import { useAuth } from '../auth/AuthContext'
import { leaveToLogIn, loginOutcome } from '../lib/providerLogin'
import { tankTitle } from '../lib/useMyTanks'
import { forgetVisitorTank, visitorTankKeys } from '../lib/visitorTanks'
import { useToast } from './Toasts'
import { Button, Modal, TextField } from './ui'
import { USERNAME_PATTERN, UsernameForm } from './UsernameForm'

function TermsNote({ onLeave }: { onLeave: () => void }) {
  return (
    <p className="text-center text-xs text-muted">
      By creating an account you accept the{' '}
      <Link to="/terms" onClick={onLeave} className="underline hover:text-ink">
        terms
      </Link>{' '}
      and{' '}
      <Link to="/privacy" onClick={onLeave} className="underline hover:text-ink">
        privacy notice
      </Link>
      .
    </p>
  )
}

// Log in or sign up without leaving the page, then offer to keep the tanks built as a visitor
export function AuthDialog() {
  const { user, ready, provider, dialog, closeDialog, openDialog, login, register } = useAuth()
  const [params, setParams] = useSearchParams()
  const toast = useToast()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<{ username?: string; password?: string; form?: string }>({})
  const [busy, setBusy] = useState(false)
  const [visitorTanks, setVisitorTanks] = useState<Fishtank[] | null>(null)
  const [choosingUsername, setChoosingUsername] = useState(false)

  const mode = dialog?.mode ?? 'login'
  useEffect(() => {
    setErrors({})
    setPassword('')
  }, [dialog?.mode])

  const checkLocally = () => {
    if (mode === 'login') return {}
    const found: typeof errors = {}
    if (!USERNAME_PATTERN.test(username)) found.username = '3 to 32 letters, digits, dots, dashes or underscores'
    if (password.length < 8 || password.length > 128) found.password = 'At least 8 characters'
    return found
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const found = checkLocally()
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      const user = mode === 'login' ? await login(username, password) : await register(username, password)
      toast({ tone: 'success', title: mode === 'login' ? `Welcome back, ${user.username}` : `Welcome, ${user.username}` })
      setPassword('')
      await offerToKeepTanks()
    } catch (reason) {
      if (reason instanceof ApiError && (reason.field === 'username' || reason.field === 'password')) {
        setErrors({ [reason.field]: reason.message })
      } else {
        setErrors({ form: reason instanceof Error ? reason.message : String(reason) })
      }
    } finally {
      setBusy(false)
    }
  }

  const offerToKeepTanks = async () => {
    const tanks = await Promise.all(visitorTankKeys().map((key) => api.getTank(key).catch(() => null)))
    const open = tanks.filter((tank): tank is Fishtank => tank !== null && !tank.saved && tank.fish.length > 0)
    if (open.length) setVisitorTanks(open)
    else closeDialog()
  }

  const keepTanks = async () => {
    if (!visitorTanks) return
    setBusy(true)
    let kept = 0
    for (const tank of visitorTanks) {
      try {
        await api.saveTank(tank.key)
        forgetVisitorTank(tank.key)
        kept++
      } catch {
        // an expired tank cannot be kept, the others still are
      }
    }
    setBusy(false)
    setVisitorTanks(null)
    closeDialog()
    toast({ tone: 'success', title: kept === 1 ? 'Your tank is saved' : `${kept} tanks are saved`, detail: 'Find them under My tanks.' })
    window.dispatchEvent(new Event('fishtank:tanks-changed'))
  }

  // back from the login provider, the address says how it went
  const outcome = loginOutcome(params)
  const handled = useRef(false)
  useEffect(() => {
    if (!outcome || !ready || handled.current) return
    handled.current = true
    setParams(
      (current) => {
        current.delete('login')
        return current
      },
      { replace: true },
    )
    if (outcome === 'failed') toast({ tone: 'danger', title: 'You are not logged in', detail: 'Something went wrong, please try again.' })
    if (outcome === 'unavailable') {
      toast({ tone: 'danger', title: 'Logging in does not work right now', detail: 'Please try again later. Everything a visitor can do still works.' })
    }
    // an address someone typed or shared says nothing about this browser
    if (!user) return
    if (outcome === 'new') setChoosingUsername(true)
    if (outcome === 'ok') {
      toast({ tone: 'success', title: `Welcome back, ${user.username}` })
      void offerToKeepTanks()
    }
  }, [outcome, ready, user]) // eslint-disable-line react-hooks/exhaustive-deps

  if (choosingUsername && user) {
    const done = () => {
      setChoosingUsername(false)
      void offerToKeepTanks()
    }
    return (
      <Modal open onClose={done} title="Welcome to Fishtank">
        <p className="mb-4 text-sm text-muted">
          Choose your username. People you share a tank with can see it, so it does not have to be your real name. You can change it later.
        </p>
        <UsernameForm submitLabel="Continue" onDone={done} />
        <div className="mt-4">
          <TermsNote onLeave={() => setChoosingUsername(false)} />
        </div>
      </Modal>
    )
  }

  if (visitorTanks) {
    return (
      <Modal open onClose={() => { setVisitorTanks(null); closeDialog() }} title="Keep the tanks you built?">
        <p className="text-sm text-muted">
          You built {visitorTanks.length === 1 ? 'a tank' : `${visitorTanks.length} tanks`} before logging in. Keep{' '}
          {visitorTanks.length === 1 ? 'it' : 'them'} in your account, so {visitorTanks.length === 1 ? 'it does' : 'they do'} not expire.
        </p>
        <ul className="mt-4 space-y-1 text-sm">
          {visitorTanks.map((tank) => (
            <li key={tank.key} className="flex justify-between rounded-lg bg-surface-2 px-3 py-2">
              <span>{tankTitle(tank)}</span>
              <span className="text-muted">{tank.fish.reduce((total, entry) => total + entry.count, 0)} fish</span>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => { setVisitorTanks(null); closeDialog() }}>
            Not now
          </Button>
          <Button busy={busy} onClick={keepTanks}>
            Keep {visitorTanks.length === 1 ? 'it' : 'them'}
          </Button>
        </div>
      </Modal>
    )
  }

  if (provider) {
    return (
      <Modal open={dialog !== null} onClose={closeDialog} title={mode === 'login' ? 'Log in' : 'Create your account'}>
        {dialog?.reason && <p className="mb-4 rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-strong">{dialog.reason}</p>}
        <p className="mb-4 text-sm text-muted">
          {mode === 'login'
            ? 'You log in on a separate page and come back here right after. New here? Your account is created there too.'
            : 'You sign up on a separate page, for example with your Google account, and come back here right after.'}
        </p>
        <Button className="w-full" onClick={() => leaveToLogIn()}>
          Continue
        </Button>
        {/* a first login creates the account, whichever button opened this */}
        <div className="mt-4">
          <TermsNote onLeave={closeDialog} />
        </div>
      </Modal>
    )
  }

  return (
    <Modal open={dialog !== null} onClose={closeDialog} title={mode === 'login' ? 'Log in' : 'Create your account'}>
      {dialog?.reason && <p className="mb-4 rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-strong">{dialog.reason}</p>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField
          label="Username"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          error={errors.username}
          hint={mode === 'register' ? 'Letters, digits, dots, dashes or underscores' : undefined}
          required
        />
        <TextField
          label="Password"
          type="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
          hint={mode === 'register' ? 'At least 8 characters' : undefined}
          required
        />
        {errors.form && (
          <p role="alert" className="text-sm text-danger">
            {errors.form}
          </p>
        )}
        <Button type="submit" busy={busy} className="w-full">
          {mode === 'login' ? 'Log in' : 'Create account'}
        </Button>
        {mode === 'register' && (
          <TermsNote onLeave={closeDialog} />
        )}
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        {mode === 'login' ? 'New here? ' : 'Already have an account? '}
        <button
          type="button"
          onClick={() => openDialog(mode === 'login' ? 'register' : 'login')}
          className="font-medium text-brand hover:underline"
        >
          {mode === 'login' ? 'Create an account' : 'Log in'}
        </button>
      </p>
    </Modal>
  )
}
