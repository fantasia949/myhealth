import React, { Fragment } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { XMarkIcon, ClipboardDocumentIcon, CheckIcon } from '@heroicons/react/24/outline'
import { createGist } from '../../service/gist'
import { Spinner } from '../../components/ui/Spinner'

const Markdown = React.lazy(() => import('react-markdown'))

interface AskAIDrawerProps {
  canvasText: string | null
  selected: string[]
  gistToken: string | null
  onClose: () => void
}

export default function AskAIDrawer({
  canvasText,
  selected,
  gistToken,
  onClose,
}: AskAIDrawerProps) {
  const [copiedFor, setCopiedFor] = React.useState<string | null>(null)
  const isCopied = !!canvasText && copiedFor === canvasText
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const gistRequestIdRef = React.useRef(0)
  const isMountedRef = React.useRef(true)
  const [gistUrl, setGistUrl] = React.useState<string | null>(null)
  const [gistError, setGistError] = React.useState<string | null>(null)
  const [isGistLoading, setIsGistLoading] = React.useState(false)

  React.useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const handleClose = React.useCallback(() => {
    gistRequestIdRef.current++
    setCopiedFor(null)
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }
    setGistUrl(null)
    setGistError(null)
    setIsGistLoading(false)
    onClose()
  }, [onClose])

  return (
    <Transition appear show={!!canvasText} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={handleClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/50" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-end p-0 text-center">
            <Transition.Child
              as={Fragment}
              enter="transform transition ease-in-out duration-500 sm:duration-700"
              enterFrom="translate-x-full"
              enterTo="translate-x-0"
              leave="transform transition ease-in-out duration-500 sm:duration-700"
              leaveFrom="translate-x-0"
              leaveTo="translate-x-full"
            >
              <Dialog.Panel className="flex flex-col w-full max-w-3xl transform overflow-hidden bg-[#222222] text-dark-text p-6 text-left align-middle shadow-xl transition-all h-screen ml-auto border-l border-gray-700">
                <Dialog.Title
                  as="div"
                  className="flex justify-between items-center text-lg font-medium leading-6 mb-4"
                >
                  <span>Biomarker</span>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
                    aria-label="Close dialog"
                    title="Close dialog"
                  >
                    <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                  </button>
                </Dialog.Title>
                <div className="mt-2 prose prose-invert max-w-none overflow-y-auto">
                  <React.Suspense
                    fallback={
                      <div className="flex items-center gap-2 py-4 text-gray-400">
                        <Spinner />
                        <span>Rendering response...</span>
                      </div>
                    }
                  >
                    <Markdown>{canvasText}</Markdown>
                  </React.Suspense>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard
                        .writeText(canvasText || '')
                        .then(() => {
                          setCopiedFor(canvasText || '')
                          if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
                          copyTimerRef.current = setTimeout(() => setCopiedFor(null), 2000)
                        })
                        .catch((err) => console.error('Failed to copy to clipboard:', err))
                    }}
                    className={`px-4 py-2 border rounded flex items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent min-w-[160px] ${
                      isCopied
                        ? 'border-green-600 text-green-400 bg-green-900/20'
                        : 'border-gray-600 text-gray-300 hover:bg-gray-700 hover:text-white'
                    }`}
                    title="Copy analysis to clipboard"
                    aria-live="polite"
                  >
                    {isCopied ? (
                      <>
                        <CheckIcon className="h-5 w-5" aria-hidden="true" /> Copied!
                      </>
                    ) : (
                      <>
                        <ClipboardDocumentIcon className="h-5 w-5" aria-hidden="true" /> Copy
                        Analysis
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="px-4 py-2 bg-accent text-white rounded hover:bg-accent/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    disabled={isGistLoading}
                    aria-busy={isGistLoading}
                    title="Save analysis to Gist"
                    aria-live="polite"
                    onClick={async () => {
                      const reqId = ++gistRequestIdRef.current
                      setIsGistLoading(true)
                      setGistError(null)
                      setGistUrl(null)
                      if (!gistToken) {
                        setGistError('Please provide a Gist token.')
                        setIsGistLoading(false)
                        return
                      }
                      try {
                        const url = await createGist(canvasText!, gistToken, selected.join('_'))
                        if (!isMountedRef.current || reqId !== gistRequestIdRef.current) return
                        setGistUrl(url)
                      } catch (err: any) {
                        if (!isMountedRef.current || reqId !== gistRequestIdRef.current) return
                        setGistError(err.message)
                      } finally {
                        if (isMountedRef.current && reqId === gistRequestIdRef.current) {
                          setIsGistLoading(false)
                        }
                      }
                    }}
                  >
                    {isGistLoading ? (
                      <>
                        <Spinner /> Saving...
                      </>
                    ) : (
                      'Save to Gist'
                    )}
                  </button>
                  {gistUrl && (
                    <div className="w-full mt-1">
                      <a
                        href={gistUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent hover:underline"
                      >
                        View Gist
                      </a>
                    </div>
                  )}
                  {gistError && <div className="w-full mt-1 text-red-500">{gistError}</div>}
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}
