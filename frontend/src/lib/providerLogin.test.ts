import { describe, expect, it } from 'vitest'

import { loginAddress, loginOutcome } from './providerLogin'

describe('loginAddress', () => {
  it('keeps the whole page to come back to', () => {
    const address = new URL(loginAddress('/fish?q=neon&size=3', 'signup'), 'https://example.org')
    expect(address.pathname).toBe('/fishtank_api/auth/start')
    expect(address.searchParams.get('next')).toBe('/fish?q=neon&size=3')
    expect(address.searchParams.get('prompt')).toBe('signup')
  })
})

describe('loginOutcome', () => {
  it('only knows the outcomes the api sends', () => {
    expect(loginOutcome(new URLSearchParams('login=new'))).toBe('new')
    expect(loginOutcome(new URLSearchParams('login=<b>'))).toBeNull()
    expect(loginOutcome(new URLSearchParams(''))).toBeNull()
  })
})
