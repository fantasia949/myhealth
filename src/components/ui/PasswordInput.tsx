import React from 'react'
import cn from 'classnames'
import { EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline'

interface PasswordInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  show: boolean
  setShow: (show: boolean) => void
  toggleLabel?: string
}

export const PasswordInput = React.memo(
  ({ show, setShow, toggleLabel = 'value', className, ...props }: PasswordInputProps) => (
    <div className="relative w-full">
      <input
        {...props}
        type={show ? 'text' : 'password'}
        className={cn(
          'w-full px-3 py-2 bg-dark-bg text-dark-text placeholder-gray-400 border border-gray-600 rounded focus:outline-none focus:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500 pr-11',
          className,
        )}
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[24px] min-h-[24px] flex items-center justify-center text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        aria-label={show ? `Hide ${toggleLabel}` : `Show ${toggleLabel}`}
        title={show ? `Hide ${toggleLabel}` : `Show ${toggleLabel}`}
        aria-pressed={show}
      >
        {show ? (
          <EyeSlashIcon className="h-5 w-5" aria-hidden="true" />
        ) : (
          <EyeIcon className="h-5 w-5" aria-hidden="true" />
        )}
      </button>
    </div>
  ),
)
