// Logging in at a login provider: the browser leaves for its page and comes back with ?login= in the address

const OUTCOMES = ['ok', 'new', 'cancelled', 'failed', 'unavailable'] as const
export type LoginOutcome = (typeof OUTCOMES)[number]

// page is the path and query to come back to. prompt "login" asks again who is there, "signup" opens the sign up page
export function loginAddress(page: string, prompt?: 'login' | 'signup') {
  const params = new URLSearchParams({ next: page })
  if (prompt) params.set('prompt', prompt)
  return `/fishtank_api/auth/start?${params}`
}

export function leaveToLogIn(prompt?: 'login' | 'signup') {
  window.location.assign(loginAddress(window.location.pathname + window.location.search, prompt))
}

// how the login went, null when the page was not opened by one
export function loginOutcome(params: URLSearchParams): LoginOutcome | null {
  const value = params.get('login')
  return OUTCOMES.find((outcome) => outcome === value) ?? null
}
