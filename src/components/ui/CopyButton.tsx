import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline'

interface CopyButtonProps {
  isCopied: boolean
  onClick: () => void
  label?: string
  copiedLabel?: string
  ariaLabel?: string
  title?: string
  liveMessage?: string
  size?: 'compact' | 'md'
}

export default function CopyButton({
  isCopied,
  onClick,
  label = 'Copy',
  copiedLabel = 'Copied!',
  ariaLabel,
  title = 'Copy to clipboard',
  liveMessage = 'Copied to clipboard',
  size = 'compact',
}: CopyButtonProps) {
  const sizeClasses =
    size === 'md'
      ? 'px-4 py-2 text-sm gap-2 min-w-[160px]'
      : 'min-h-[24px] px-2 py-1 text-xs gap-1 min-w-[70px]'
  const iconClass = size === 'md' ? 'h-5 w-5' : 'h-4 w-4'

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        className={`border rounded flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${sizeClasses} ${
          isCopied
            ? 'border-green-600 text-green-400 bg-green-900/20'
            : 'border-gray-600 text-gray-300 hover:bg-gray-700 hover:text-white'
        }`}
        title={isCopied ? copiedLabel : title}
        aria-label={ariaLabel}
      >
        {isCopied ? (
          <>
            <CheckIcon className={iconClass} aria-hidden="true" /> {copiedLabel}
          </>
        ) : (
          <>
            <ClipboardDocumentIcon className={iconClass} aria-hidden="true" /> {label}
          </>
        )}
      </button>
      <span className="sr-only" aria-live="polite">
        {isCopied ? liveMessage : ''}
      </span>
    </>
  )
}
