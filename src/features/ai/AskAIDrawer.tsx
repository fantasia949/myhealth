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
  const [renderedContent, setRenderedContent] = React.useState<{
    text: string
    selected: string[]
  } | null>(canvasText ? { text: canvasText, selected } : null)
  if (canvasText && canvasText !== renderedContent?.text) {
    setRenderedContent({ text: canvasText, selected })
  }

  const activeText = canvasText ?? renderedContent?.text ?? ''
  const activeSelected = canvasText ? selected : (renderedContent?.selected ?? selected)

  const [copiedFor, setCopiedFor] = React.useState<string | null>(null)
  const isCopied = !!activeText && copiedFor === activeText
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const gistRequestIdRef = React.useRef(0)
  const gistAbortRef = React.useRef<AbortController | null>(null)
  const isMountedRef = React.useRef(true)
  const [gistUrl, setGistUrl] = React.useState<string | null>(null)
  const [gistError, setGistError] = React.useState<string | null>(null)
  const [isGistLoading, setIsGistLoading] = React.useState(false)

  React.useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      gistAbortRef.current?.abort()
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const handleClose = React.useCallback(() => {
    gistRequestIdRef.current++
    gistAbortRef.current?.abort()
    gistAbortRef.current = null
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

  const dialogTitle =
    activeSelected.length > 0
      ? `Biomarker Analysis: ${activeSelected.slice(0, 3).join(', ')}${activeSelected.length > 3 ? ` +${activeSelected.length - 3}` : ''}`
      : 'Biomarker Analysis'

  return (
    <Transition
      appear
      show={!!canvasText}
      as={Fragment}
      afterLeave={() => setRenderedContent(null)}
    >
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
              <Dialog.Panel className="flex flex-col w-full max-w-3xl transform overflow-hidden bg-[#222222] text-dark-text p-6 text-left align-middle shadow-xl transition-all h-dvh ml-auto border-l border-gray-700">
                <Dialog.Title
                  as="div"
                  className="flex justify-between items-center text-lg font-medium leading-6 mb-4 shrink-0 gap-4"
                >
                  <span className="truncate">{dialogTitle}</span>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded shrink-0"
                    aria-label="Close dialog"
                    title="Close dialog"
                  >
                    <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                  </button>
                </Dialog.Title>
                <div className="mt-2 prose prose-invert max-w-none overflow-y-auto flex-1 min-h-0">
                  <React.Suspense
                    fallback={
                      <div className="flex items-center gap-2 py-4 text-gray-400">
                        <Spinner />
                        <span>Rendering response...</span>
                      </div>
                    }
                  >
                    <Markdown>{activeText}</Markdown>
                  </React.Suspense>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (!navigator.clipboard?.writeText) {
                        setGistError('Clipboard access is unavailable in this browser.')
                        return
                      }
                      navigator.clipboard
                        .writeText(activeText)
                        .then(() => {
                          if (!isMountedRef.current) return
                          setCopiedFor(activeText)
                          if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
                          copyTimerRef.current = setTimeout(() => {
                            if (isMountedRef.current) setCopiedFor(null)
                          }, 2000)
                        })
                        .catch((err) => {
                          console.error('Failed to copy to clipboard:', err)
                          if (isMountedRef.current) {
                            setGistError('Failed to copy analysis to clipboard.')
                          }
                        })
                    }}
                    className={`px-4 py-2 border rounded flex items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent min-w-[160px] ${
                      isCopied
                        ? 'border-green-600 text-green-400 bg-green-900/20'
                        : 'border-gray-600 text-gray-300 hover:bg-gray-700 hover:text-white'
                    }`}
                    title="Copy analysis to clipboard"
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
                  <span className="sr-only" aria-live="polite">
                    {isCopied ? 'Analysis copied to clipboard' : ''}
                  </span>
                  <button
                    type="button"
                    className="px-4 py-2 bg-accent text-white rounded hover:bg-accent/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    disabled={isGistLoading}
                    aria-busy={isGistLoading}
                    title="Save analysis to Gist"
                    onClick={async () => {
                      const reqId = ++gistRequestIdRef.current
                      gistAbortRef.current?.abort()
                      const controller = new AbortController()
                      gistAbortRef.current = controller
                      setIsGistLoading(true)
                      setGistError(null)
                      setGistUrl(null)
                      const trimmedToken = gistToken?.trim()
                      if (!trimmedToken) {
                        setGistError('Please provide a Gist token.')
                        setIsGistLoading(false)
                        return
                      }
                      try {
                        const url = await createGist(
                          activeText,
                          trimmedToken,
                          activeSelected.join('_'),
                          controller.signal,
                        )
                        if (!isMountedRef.current || reqId !== gistRequestIdRef.current) return
                        const parsed = new URL(url)
                        if (parsed.protocol !== 'https:') {
                          throw new Error('Invalid Gist URL protocol.')
                        }
                        setGistUrl(url)
                      } catch (err: any) {
                        if (err?.name === 'AbortError') return
                        if (!isMountedRef.current || reqId !== gistRequestIdRef.current) return
                        setGistError(err?.message || 'Failed to save to Gist')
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
                  <span className="sr-only" aria-live="polite">
                    {isGistLoading
                      ? 'Saving analysis to Gist...'
                      : gistUrl
                        ? 'Analysis saved to Gist'
                        : ''}
                  </span>
                  {gistUrl && (
                    <div className="w-full mt-1">
                      <a
                        href={gistUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
                      >
                        View Gist
                      </a>
                    </div>
                  )}
                  {gistError && (
                    <div className="w-full mt-1 text-red-400" role="alert">
                      {gistError}
                    </div>
                  )}
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}
