import type { ReactNode } from 'react'

// One set of thin line icons, drawn on the same grid so they sit alike in every button
function Icon({ className = 'size-4', children }: { className?: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 16 16" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  )
}

type IconProps = { className?: string }

export const PlusIcon = (props: IconProps) => <Icon {...props}><path d="M8 3.5v9M3.5 8h9" /></Icon>
export const MinusIcon = (props: IconProps) => <Icon {...props}><path d="M3.5 8h9" /></Icon>
export const CloseIcon = (props: IconProps) => <Icon {...props}><path d="m4 4 8 8M12 4l-8 8" /></Icon>
export const PencilIcon = (props: IconProps) => <Icon {...props}><path d="M10.7 3.2 12.8 5.3 5.6 12.5 3 13l.5-2.6z" /></Icon>
export const SearchIcon = (props: IconProps) => <Icon {...props}><circle cx="7" cy="7" r="4.25" /><path d="m10.2 10.2 3.3 3.3" /></Icon>
export const BackIcon = (props: IconProps) => <Icon {...props}><path d="M13 8H3.5M7 4.5 3.5 8 7 11.5" /></Icon>
export const OutsideIcon = ({ className = 'size-3' }: IconProps) => <Icon className={`inline-block ${className}`}><path d="M5 11 11.5 4.5M6 4.5h5.5V10" /></Icon>
