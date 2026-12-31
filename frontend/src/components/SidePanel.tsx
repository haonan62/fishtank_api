import { useEffect, type ReactNode } from 'react'

// A panel sliding in from the right, over the page it was opened from
export function SidePanel({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-30 flex justify-end bg-black/30" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="animate-rise-in h-full w-full max-w-lg overflow-y-auto bg-surface p-6 sm:p-8 shadow-[var(--shadow-pop)]"
      >
        <div className="mb-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="size-9 rounded-lg text-2xl leading-none text-muted hover:bg-surface-2 hover:text-ink"
            aria-label="Close"
          >
            ×
          </button>
        </div>
        {children}
      </aside>
    </div>
  )
}
