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
  panelClassName,
}: InfoTooltipProps) {
  const [pinned, setPinned] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [alignRight, setAlignRight] = useState(false)
  const open = pinned || hovered || focused
  const tooltipId = useId()
  const containerRef = useRef<HTMLDivElement>(null)

  const updateAlignment = () => {
    if (panelClassName) return
    const rect = containerRef.current?.getBoundingClientRect()
    if (rect) {
      const estimatedWidth = Math.min(192, window.innerWidth - 32)
      setAlignRight(rect.left + estimatedWidth > window.innerWidth - 8)
    }
  }

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setPinned(false)
        setHovered(false)
        setFocused(false)
      }
    }
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        e.target instanceof Node &&
        !containerRef.current.contains(e.target)
      ) {
        setPinned(false)
        setHovered(false)
        setFocused(false)
      }
    }
    document.addEventListener('keydown', handleKeyDown, true)
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown, { passive: true })
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
    }
  }, [open])

  const computedPanelClass =
    panelClassName ??
    `${alignRight ? 'right-0' : 'left-0'} top-full mt-1 w-64 max-w-[calc(100vw-2rem)]`

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center ${className}`}
      onMouseEnter={() => {
        updateAlignment()
        setHovered(true)
      }}
      onMouseLeave={() => setHovered(false)}
      onBlur={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
          setFocused(false)
          setPinned(false)
        }
      }}
    >
      <button
        type="button"
        onFocus={() => {
          updateAlignment()
          setFocused(true)
        }}
        onClick={() => {
          if (pinned) {
            setPinned(false)
            setHovered(false)
            setFocused(false)
          } else {
            updateAlignment()
            setPinned(true)
          }
        }}
        aria-label={label}
        aria-describedby={open ? tooltipId : undefined}
        className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center rounded-full border border-gray-500 text-xs text-gray-300 hover:text-white hover:border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors"
      >
        ?
      </button>
      {open && (
        <div
          id={tooltipId}
          role="tooltip"
          className={`absolute z-30 p-2.5 text-xs text-gray-200 bg-[#1a1a1a] border border-gray-600 rounded shadow-xl leading-relaxed before:content-[''] before:absolute before:-top-2 before:inset-x-0 before:h-2 ${computedPanelClass}`}
        >
          {children}
        </div>
      )}
    </div>
  )
}
