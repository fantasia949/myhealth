import cn from 'classnames'
import { Spinner } from './Spinner'

interface FloatingStatusToastProps {
  label: string
  className?: string
}

export function FloatingStatusToast({ label, className }: FloatingStatusToastProps) {
  return (
    <div
      className={cn(
        'fixed bottom-4 right-4 z-50 flex items-center justify-center px-4 py-3 bg-gray-800 text-gray-200 rounded-md shadow-xl border border-gray-700 gap-3 motion-safe:animate-pulse max-w-[calc(100vw-2rem)]',
        className,
      )}
      aria-busy="true"
      role="status"
      aria-live="polite"
    >
      <Spinner />
      <span className="text-sm font-medium">{label}</span>
    </div>
  )
}
