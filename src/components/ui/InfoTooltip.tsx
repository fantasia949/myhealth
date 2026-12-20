import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

interface InfoTooltipProps {
  label: string
  children: ReactNode
  className?: string
  panelClassName?: string
}

export default function InfoTooltip({
  label,
  children,
  className = '',
  panelClassName = 'left-0 top-6 w-64',
}: InfoTooltipProps) {
  const [pinned, setPinned] = useState(false)
  const [hovered, setHovered] = useState(false)
  const open = pinned || hovered
  const tooltipId = useId()
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setPinned(false)
        setHovered(false)
      }
    }
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPinned(false)
        setHovered(false)
      }
    }
    document.addEventListener('keydown', handleKeyDown, true)
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
    }
  }, [open])

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={() => {
          if (pinned) {
            setPinned(false)
            setHovered(false)
          } else {
            setPinned(true)
          }
        }}
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        className="w-5 h-5 inline-flex items-center justify-center rounded-full border border-gray-500 text-xs text-gray-300 hover:text-white hover:border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors"
      >
        ?
      </button>
      {open && (
        <div
          id={tooltipId}
          role="tooltip"
          className={`absolute z-30 p-2.5 text-xs text-gray-200 bg-[#1a1a1a] border border-gray-600 rounded shadow-xl leading-relaxed ${panelClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  )
}
