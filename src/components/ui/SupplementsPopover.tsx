import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react'
import { BeakerIcon, CalculatorIcon } from '@heroicons/react/24/outline'
import { useAtomValue } from 'jotai'
import { supplementFrequenciesAtom } from '../../atom/dataAtom'

interface SupplementsPopoverProps {
  supps: string[]
  items?: string[]
  dateLabel?: string
  onSupplementClick?: (suppName: string) => void
}

export default function SupplementsPopover({
  supps,
  items,
  dateLabel,
  onSupplementClick,
}: SupplementsPopoverProps) {
  const suppFrequencies = useAtomValue(supplementFrequenciesAtom)

  const hasSupps = Array.isArray(supps) && supps.length > 0
  const hasItems = Array.isArray(items) && items.length > 0
  if (!hasSupps && !hasItems) return null

  const labelSuffix = dateLabel ? ` for ${dateLabel}` : ''
  const dateContext = dateLabel ? ` on ${dateLabel}` : ' on this date'
  const suppCount = hasSupps ? supps.length : 0
  const itemCount = hasItems && items ? items.length : 0
  const triggerAriaLabel = hasSupps
    ? `View ${suppCount} supplement${suppCount !== 1 ? 's' : ''}${labelSuffix}`
    : `View ${itemCount} stack change${itemCount !== 1 ? 's' : ''}${labelSuffix}`
  const triggerTitle = hasSupps
    ? `View ${suppCount} supplement${suppCount !== 1 ? 's' : ''} taken${dateContext}`
    : `View ${itemCount} stack change${itemCount !== 1 ? 's' : ''}${dateContext}`
  const StackHeading = hasSupps ? 'h4' : 'h3'

  return (
    <Popover className="w-full h-full flex justify-center items-center">
      <PopoverButton
        aria-label={triggerAriaLabel}
        title={triggerTitle}
        className="min-w-[24px] min-h-[24px] w-full h-full cursor-pointer hover:bg-gray-800 hover:text-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded font-bold transition-colors flex justify-center items-center p-1"
      >
        <BeakerIcon className="h-5 w-5" aria-hidden="true" />
      </PopoverButton>
      <PopoverPanel
        transition
        anchor={{ to: 'top', gap: '0.5rem', padding: 8 }}
        className="z-50 w-72 max-w-[calc(100vw-1rem)] p-4 bg-[#1a1a1a] border border-gray-600 rounded shadow-xl text-left text-sm text-gray-200 max-h-[min(20rem,var(--anchor-max-height))] overflow-y-auto flex flex-col gap-2 transition duration-200 ease-in-out data-[closed]:translate-y-1 data-[closed]:opacity-0"
      >
        {({ close }) => (
          <>
            {hasSupps && (
              <>
                <h3 className="font-semibold text-gray-400 text-xs uppercase tracking-wider mb-1">
                  Supplements{dateLabel ? ` (${dateLabel})` : ''}
                </h3>
                <ul className="list-none pl-0 space-y-1">
                  {supps.map((supp, idx) => (
                    <li
                      key={`${supp}-${idx}`}
                      className="break-words flex justify-between items-center gap-2"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="break-words">{supp}</span>
                        {onSupplementClick && (
                          <button
                            type="button"
                            onClick={() => {
                              close()
                              onSupplementClick(supp)
                            }}
                            className="min-w-[24px] min-h-[24px] shrink-0 inline-flex items-center justify-center text-gray-400 hover:text-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded p-0.5 transition-colors"
                            title={`Correlate ${supp} with biomarkers`}
                            aria-label={`Correlate ${supp} with biomarkers`}
                          >
                            <CalculatorIcon className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </span>
                      <span
                        className="text-gray-400 font-mono text-xs shrink-0"
                        title="Frequency across all records"
                      >
                        ({suppFrequencies.get(supp) || 0})
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {hasItems && (
              <div className={hasSupps ? 'border-t border-gray-700 pt-2 mt-1' : ''}>
                <StackHeading className="font-semibold text-gray-400 text-xs uppercase tracking-wider mb-1">
                  Stack Changes{!hasSupps && dateLabel ? ` (${dateLabel})` : ''}
                </StackHeading>
                <ul className="list-disc pl-4 space-y-0.5 text-xs text-gray-300">
                  {items.map((item, idx) => (
                    <li key={`${item}-${idx}`} className="break-words">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </PopoverPanel>
    </Popover>
  )
}
