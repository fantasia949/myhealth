import { Fragment, type MutableRefObject, type ReactNode } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { XMarkIcon } from '@heroicons/react/24/outline'

interface DrawerProps {
  open: boolean
  onClose: () => void
  title: ReactNode
  titleText?: string
  panelId?: string
  panelClassName?: string
  headerClassName?: string
  headerLeading?: ReactNode
  headerActions?: ReactNode
  backdropClassName?: string
  dialogClassName?: string
  initialFocus?: MutableRefObject<HTMLElement | null>
  beforeEnter?: () => void
  afterLeave?: () => void
  closeLabel?: string
  children: ReactNode
}

export default function Drawer({
  open,
  onClose,
  title,
  titleText,
  panelId,
  panelClassName = 'w-full max-w-3xl bg-[#222222] text-dark-text border-l border-gray-700 flex flex-col',
  headerClassName = 'p-6 pb-4 flex justify-between items-center shrink-0 gap-4',
  headerLeading,
  headerActions,
  backdropClassName = 'fixed inset-0 bg-black/50',
  dialogClassName = 'relative z-50',
  initialFocus,
  beforeEnter,
  afterLeave,
  closeLabel = 'Close dialog',
  children,
}: DrawerProps) {
  return (
    <Transition appear show={open} as={Fragment} beforeEnter={beforeEnter} afterLeave={afterLeave}>
      <Dialog as="div" className={dialogClassName} initialFocus={initialFocus} onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className={backdropClassName} />
        </Transition.Child>

        <div className="fixed inset-0 overflow-hidden pointer-events-none">
          <div className="flex min-h-full items-center justify-end p-0 text-center">
            <Transition.Child
              as={Fragment}
              enter="transform transition ease-in-out duration-300 sm:duration-500"
              enterFrom="translate-x-full"
              enterTo="translate-x-0"
              leave="transform transition ease-in-out duration-300 sm:duration-500"
              leaveFrom="translate-x-0"
              leaveTo="translate-x-full"
            >
              <Dialog.Panel
                id={panelId}
                className={`pointer-events-auto transform overflow-hidden text-left align-middle shadow-xl h-dvh ml-auto ${panelClassName}`}
              >
                <div className={headerClassName}>
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {headerLeading}
                    <Dialog.Title
                      as="h2"
                      className="text-lg font-medium leading-6 truncate"
                      title={titleText ?? (typeof title === 'string' ? title : undefined)}
                    >
                      {title}
                    </Dialog.Title>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {headerActions}
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded shrink-0"
                      aria-label={closeLabel}
                      title={closeLabel}
                    >
                      <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {children}
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}
