import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'

import { useAuth } from '../auth/AuthContext'
import { useDueCount } from '../lib/reminders'
import { useOnline } from '../lib/useOnline'
import { AuthDialog } from './AuthDialog'
import { CATALOGUE_PATHS } from './CatalogueTabs'
import { buttonClasses } from './ui'

export function Logo() {
  return (
    <Link to="/" className="flex shrink-0 items-center gap-2 text-xl" aria-label="Fishtank home">
      <img src="/favicon.svg" alt="" className="size-7" />
      Fishtank
    </Link>
  )
}

const ICONS = {
  catalogue: 'M4 4 H10 V10 H4 Z M14 4 H20 V10 H14 Z M4 14 H10 V20 H4 Z M14 14 H20 V20 H14 Z',
  tanks: 'M3 5 H21 V19 H3 Z M3 10 C6 7.5 9 12 12 9.8 C15 7.5 18 12 21 9.8',
  guide: 'M6 4 H18 V20 H6 Z M9.5 9 H14.5 M9.5 13 H14.5',
  admin: 'M4 7 H20 M4 12 H20 M4 17 H20 M9 5 V9 M15 10 V14 M8 15 V19',
  account: 'M12 12 A4 4 0 1 0 12 4 A4 4 0 0 0 12 12 Z M4.5 20.5 C5.5 15.5 18.5 15.5 19.5 20.5',
}

// An icon over its label, the same in the rail on wide screens and in the bar at the bottom of a phone
function ItemContent({ icon, label, active, count = 0 }: { icon: keyof typeof ICONS; label: string; active: boolean; count?: number }) {
  return (
    <>
      <span
        className={`relative flex h-8 w-14 items-center justify-center rounded-full transition-colors ${active ? 'bg-brand-soft text-ink' : 'text-muted group-hover:bg-surface-2'}`}
      >
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d={ICONS[icon]} />
        </svg>
        {count > 0 && (
          <span
            className="absolute -top-0.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-medium text-on-danger"
            title={`${count} ${count === 1 ? 'tank is' : 'tanks are'} due for a water change`}
          >
            {count}
            <span className="sr-only"> due for a water change</span>
          </span>
        )}
      </span>
      <span className={`text-xs font-medium ${active ? 'text-ink' : 'text-muted'}`}>{label}</span>
    </>
  )
}

const itemClasses = 'group flex min-w-16 flex-col items-center gap-1 rounded-lg py-1'

function Item({ to, icon, label, also = false, count }: { to: string; icon: keyof typeof ICONS; label: string; also?: boolean; count?: number }) {
  return (
    <NavLink to={to} className={itemClasses}>
      {({ isActive }) => <ItemContent icon={icon} label={label} active={isActive || also} count={count} />}
    </NavLink>
  )
}

function AccountItem() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const onAccount = useLocation().pathname === '/account'

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => !menu.current?.contains(event.target as Node) && setOpen(false)
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!user) return null
  return (
    <div ref={menu} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" className={itemClasses}>
        <ItemContent icon="account" label="Account" active={open || onAccount} />
      </button>
      {open && (
        // above the bar on a phone, beside the rail on wide screens
        <div
          role="menu"
          className="absolute right-0 bottom-full z-20 mb-3 w-52 rounded-xl bg-surface p-2 shadow-[var(--shadow-pop)] md:top-0 md:right-auto md:bottom-auto md:left-full md:mb-0 md:ml-3"
        >
          <p className="truncate px-3 py-2 text-xs text-muted">
            Logged in as <span className="font-medium text-ink">{user.username}</span>
            {user.role === 'admin' && ', admin'}
          </p>
          <Link to="/account" role="menuitem" onClick={() => setOpen(false)} className="block w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-surface-2">
            Your account
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false)
              await logout()
              navigate('/')
            }}
            className="w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-surface-2"
          >
            Log out
          </button>
        </div>
      )}
    </div>
  )
}

function LoginButtons() {
  const { user, ready, openDialog } = useAuth()
  if (!ready || user) return null
  return (
    <>
      <button type="button" onClick={() => openDialog('login')} className={buttonClasses('ghost', 'sm')}>
        Log in
      </button>
      <button type="button" onClick={() => openDialog('register')} className={buttonClasses('primary', 'sm')}>
        Sign up
      </button>
    </>
  )
}

export function Layout() {
  const { user } = useAuth()
  const online = useOnline()
  const due = useDueCount()
  const { pathname } = useLocation()
  // the plants, shrimp and snails are tabs of the same page
  const inCatalogue = CATALOGUE_PATHS.includes(pathname)
  // a tank opens from the list of tanks
  const inTanks = pathname.startsWith('/tanks/')
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <header className="flex h-16 shrink-0 items-center justify-between px-4 md:hidden">
        <Logo />
        <div className="flex items-center gap-1">
          <LoginButtons />
        </div>
      </header>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:sticky md:inset-x-auto md:top-0 md:flex md:h-dvh md:w-24 md:shrink-0 md:flex-col md:items-center md:border-t-0 md:border-r md:px-0 md:py-5">
        <Link to="/" className="hidden flex-col items-center gap-1.5 text-sm font-medium md:flex" aria-label="Fishtank home">
          <img src="/favicon.svg" alt="" className="size-9" />
          Fishtank
        </Link>
        <nav aria-label="Main" className="flex justify-around md:mt-8 md:flex-col md:gap-4">
          <Item to="/fish" icon="catalogue" label="Catalogue" also={inCatalogue} />
          <Item to="/my-tanks" icon="tanks" label="My tanks" also={inTanks} count={due} />
          <Item to="/guide" icon="guide" label="Guide" />
          {user?.role === 'admin' && <Item to="/admin" icon="admin" label="Admin" />}
          <AccountItem />
        </nav>
        <div className="mt-auto hidden flex-col items-center gap-1 md:flex">
          <LoginButtons />
        </div>
      </div>

      {/* the bar at the bottom of a phone covers the end of the page */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {!online && (
          <p role="status" className="bg-warn-soft px-4 py-2 text-center text-sm text-ink">
            You're offline. The fish catalogue still works, tanks need a connection.
          </p>
        )}
        <main className="flex-1">
          <Outlet />
        </main>
        <Footer />
      </div>
      <AuthDialog />
    </div>
  )
}

// FishBase's licence asks for its data to be credited and linked where it is shown
export function Footer() {
  return (
    <footer className="mt-12">
      <div className="mx-auto max-w-[90rem] px-4 py-8 text-xs leading-relaxed text-muted sm:px-8">
        <p>
          Fish data from{' '}
          <a href="https://www.fishbase.se" target="_blank" rel="noreferrer" className="underline hover:text-ink">
            FishBase
          </a>{' '}
          (Froese &amp; Pauly, 2025, CC BY-NC 4.0) and{' '}
          <a href="https://en.aqua-fish.net/" target="_blank" rel="noreferrer" className="underline hover:text-ink">
            aqua-fish.net
          </a>
          . Plants, shrimp and snails are our own list, made from fishkeeping guides. Photos from FishBase, Wikimedia Commons and
          iNaturalist, each credited to its photographer with its licence.
        </p>
        <p className="mt-2">
          A non-commercial project.{' '}
          <Link to="/guide" className="underline hover:text-ink">
            New tank guide
          </Link>{' '}
          ·{' '}
          <Link to="/privacy" className="underline hover:text-ink">
            Privacy
          </Link>{' '}
          ·{' '}
          <Link to="/terms" className="underline hover:text-ink">
            Terms
          </Link>
        </p>
      </div>
    </footer>
  )
}
