import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { api, hasSession, setLoginExpiredHandler } from '../api/client'
import type { User } from '../api/types'
import { leaveToLogIn } from '../lib/providerLogin'

export type AuthDialog = { mode: 'login' | 'register'; reason?: string } | null

interface AuthState {
  user: User | null
  // false until the login cookie is checked, so pages do not flash the logged out state
  ready: boolean
  // people log in at a login provider, Fishtank keeps no passwords
  provider: boolean
  dialog: AuthDialog
  openDialog: (mode: 'login' | 'register', reason?: string) => void
  closeDialog: () => void
  login: (username: string, password: string) => Promise<User>
  register: (username: string, password: string) => Promise<User>
  logout: () => Promise<void>
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>
  changeUsername: (username: string) => Promise<void>
  deleteAccount: (password?: string) => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [provider, setProvider] = useState(false)
  const [dialog, setDialog] = useState<AuthDialog>(null)

  useEffect(() => {
    setLoginExpiredHandler(() => {
      setUser(null)
      setDialog({ mode: 'login', reason: 'Your login has expired, please log in again.' })
    })
    const askProvider = api.usesLoginProvider().then(setProvider).catch(() => {})
    const askUser = hasSession()
      ? api
          .me()
          .then(setUser)
          .catch(() => setUser(null))
      : null
    Promise.all([askProvider, askUser]).then(() => setReady(true))
    return () => setLoginExpiredHandler(null)
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const answer = await api.login(username, password)
    setUser(answer.user)
    return answer.user
  }, [])

  const register = useCallback(async (username: string, password: string) => {
    const answer = await api.register(username, password)
    setUser(answer.user)
    return answer.user
  }, [])

  const logout = useCallback(async () => {
    try {
      const logoutUrl = await api.logout()
      if (logoutUrl) window.location.assign(logoutUrl)
    } finally {
      setUser(null)
    }
  }, [])

  // other devices are logged out, this one stays logged in
  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    setUser(await api.changePassword(currentPassword, newPassword))
  }, [])

  const changeUsername = useCallback(async (username: string) => {
    setUser(await api.changeUsername(username))
  }, [])

  const deleteAccount = useCallback(async (password?: string) => {
    const logoutUrl = await api.deleteAccount(password)
    if (logoutUrl) window.location.assign(logoutUrl)
    setUser(null)
  }, [])

  const value = useMemo<AuthState>(
    () => ({
      user,
      ready,
      provider,
      dialog,
      openDialog: (mode, reason) => {
        // the provider's page asks everything, unless there is something to say first
        if (provider && mode === 'login' && !reason) leaveToLogIn()
        else setDialog({ mode, reason })
      },
      closeDialog: () => setDialog(null),
      login,
      register,
      logout,
      changePassword,
      changeUsername,
      deleteAccount,
    }),
    [user, ready, provider, dialog, login, register, logout, changePassword, changeUsername, deleteAccount],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const state = useContext(AuthContext)
  if (!state) throw new Error('useAuth needs an AuthProvider')
  return state
}
