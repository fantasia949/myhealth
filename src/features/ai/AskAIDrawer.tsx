import React from 'react'
import { createGist } from '../../service/gist'
import { Spinner } from '../../components/ui/Spinner'
import Drawer from '../../components/ui/Drawer'
import CopyButton from '../../components/ui/CopyButton'
import { ErrorBoundary } from '../../components/ui/ErrorBoundary'
import { markdownComponents } from '../../components/ui/markdownComponents'
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard'
import { getErrorMessage, isAbortError } from '../../utils/error'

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
  const selectedKey = selected.join('\0')
  const [renderedContent, setRenderedContent] = React.useState<{
    text: string
    selected: string[]
    selectedKey: string
  } | null>(canvasText ? { text: canvasText, selected, selectedKey } : null)

  const [gistUrl, setGistUrl] = React.useState<string | null>(null)
  const [gistError, setGistError] = React.useState<string | null>(null)
  const [isGistLoading, setIsGistLoading] = React.useState(false)

  const activeText = canvasText ?? renderedContent?.text ?? ''
  const activeSelected = canvasText ? selected : (renderedContent?.selected ?? selected)

  const {
    isCopied,
    copyError,
    copy,
    reset: resetCopy,
  } = useCopyToClipboard({
    key: activeText,
    failureMessage: 'Failed to copy analysis to clipboard.',
  })

  if (
    canvasText &&
    (canvasText !== renderedContent?.text || selectedKey !== renderedContent?.selectedKey)
  ) {
    setRenderedContent({ text: canvasText, selected, selectedKey })
    setGistUrl(null)
    setGistError(null)
    setIsGistLoading(false)
  } else if (!canvasText && (isGistLoading || gistUrl !== null || gistError !== null)) {
    setGistUrl(null)
    setGistError(null)
    setIsGistLoading(false)
  }

  const gistRequestIdRef = React.useRef(0)
  const gistAbortRef = React.useRef<AbortController | null>(null)
  const isMountedRef = React.useRef(true)

  React.useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      gistAbortRef.current?.abort()
    }
  }, [])

  React.useEffect(() => {
    gistRequestIdRef.current++
    gistAbortRef.current?.abort()
    gistAbortRef.current = null
    resetCopy()
  }, [canvasText, selectedKey, resetCopy])

  const handleClose = React.useCallback(() => {
    gistRequestIdRef.current++
    gistAbortRef.current?.abort()
    gistAbortRef.current = null
    resetCopy()
    setGistUrl(null)
    setGistError(null)
    setIsGistLoading(false)
    onClose()
  }, [onClose, resetCopy])

  const handleSaveToGist = React.useCallback(async () => {
    const reqId = ++gistRequestIdRef.current
    gistAbortRef.current?.abort()
    const controller = new AbortController()
    gistAbortRef.current = controller
    setIsGistLoading(true)
    setGistError(null)
    setGistUrl(null)
    const trimmedToken = gistToken?.trim()
    if (!trimmedToken) {
      setGistError(
        'Gist Token is missing. Please enter your Gist Token in the input field at the bottom of the page.',
      )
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
      setGistUrl(url)
    } catch (err: unknown) {
      if (isAbortError(err)) return
      if (!isMountedRef.current || reqId !== gistRequestIdRef.current) return
      setGistError(getErrorMessage(err, 'Failed to save to Gist'))
    } finally {
      if (isMountedRef.current && reqId === gistRequestIdRef.current) {
        setIsGistLoading(false)
      }
    }
  }, [activeSelected, activeText, gistToken])

  const dialogTitle =
    activeSelected.length > 0
      ? `Biomarker Analysis: ${activeSelected.slice(0, 3).join(', ')}${activeSelected.length > 3 ? ` +${activeSelected.length - 3}` : ''}`
      : 'Biomarker Analysis'

  return (
    <Drawer
      open={!!canvasText}
      onClose={handleClose}
      title={dialogTitle}
      panelClassName="w-full max-w-3xl bg-[#222222] text-dark-text p-6 border-l border-gray-700 flex flex-col"
      headerClassName="text-lg font-medium leading-6 mb-4 flex justify-between items-center shrink-0 gap-4"
      afterLeave={() => {
        setRenderedContent(null)
        resetCopy()
      }}
    >
      <div
        tabIndex={0}
        role="region"
        aria-label="AI biomarker analysis content"
        className="mt-2 prose prose-invert max-w-none overflow-y-auto flex-1 min-h-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
      >
        <ErrorBoundary variant="inline" resetLabel="Retry">
          <React.Suspense
            fallback={
              <div
                role="status"
                aria-busy="true"
                className="flex items-center gap-2 py-4 text-gray-400"
              >
                <Spinner />
                <span>Rendering response...</span>
              </div>
            }
          >
            <Markdown components={markdownComponents}>{activeText}</Markdown>
          </React.Suspense>
        </ErrorBoundary>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 shrink-0">
        <CopyButton
          isCopied={isCopied}
          size="md"
          label="Copy Analysis"
          title="Copy analysis to clipboard"
          liveMessage="Analysis copied to clipboard"
          onClick={() => copy(activeText)}
        />
        <button
          type="button"
          className="px-4 py-2 bg-accent text-white rounded hover:bg-accent/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          disabled={isGistLoading || !!gistUrl}
          aria-busy={isGistLoading}
          title={gistUrl ? 'Analysis already saved to Gist' : 'Save analysis to Gist'}
          onClick={handleSaveToGist}
        >
          {isGistLoading ? (
            <>
              <Spinner /> Saving...
            </>
          ) : gistUrl ? (
            'Saved'
          ) : (
            'Save to Gist'
          )}
        </button>
        <span className="sr-only" aria-live="polite">
          {isGistLoading ? 'Saving analysis to Gist...' : gistUrl ? 'Analysis saved to Gist' : ''}
        </span>
        {gistUrl && (
          <div className="w-full mt-1">
            <a
              href={gistUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center min-h-[24px] text-blue-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
            >
              View Gist
            </a>
          </div>
        )}
        {copyError && (
          <div className="w-full mt-1 text-red-400" role="alert">
            {copyError}
          </div>
        )}
        {gistError && (
          <div className="w-full mt-1 text-red-400" role="alert">
            {gistError}
          </div>
        )}
      </div>
    </Drawer>
  )
}
