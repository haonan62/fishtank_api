// Logging in at a login provider: the browser leaves for its page and comes back with ?login= in the address

const OUTCOMES = ['ok', 'new', 'cancelled', 'failed', 'unavailable'] as const
export type LoginOutcome = (typeof OUTCOMES)[number]

// page is the path and query to come back to. askAgain makes them prove who they are
export function loginAddress(page: string, askAgain = false) {
  const params = new URLSearchParams({ next: page })
  if (askAgain) params.set('prompt', 'login')
  return `/fishtank_api/auth/start?${params}`
}

export function leaveToLogIn(askAgain = false) {
  window.location.assign(loginAddress(window.location.pathname + window.location.search, askAgain))
}

// how the login went, null when the page was not opened by one
export function loginOutcome(params: URLSearchParams): LoginOutcome | null {
  const value = params.get('login')
  return OUTCOMES.find((outcome) => outcome === value) ?? null
}
