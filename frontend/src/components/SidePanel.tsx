import { useEffect, type ReactNode } from 'react'
import { CloseIcon } from './Icons'

// A panel sliding in from the right, over the page it was opened from
export function SidePanel({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="animate-fade-in fixed inset-0 z-30 flex justify-end bg-black/30" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="animate-slide-in h-full w-full max-w-lg overflow-y-auto bg-surface p-6 sm:p-8 shadow-[var(--shadow-pop)]"
      >
        <div className="mb-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </div>
        {children}
      </aside>
    </div>
  )
}
