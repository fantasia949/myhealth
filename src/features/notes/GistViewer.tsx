import { useState, useRef, useEffect } from 'react'
import { ArrowLeftIcon, ClockIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline'
import Markdown from 'react-markdown'
import { useAtomValue } from 'jotai'
import { gistTokenAtom } from '../../atom/dataAtom'
import { getGistFiles } from '../../service/gist'
import { GistFile } from '../../service/gist.types'
import { Spinner } from '../../components/ui/Spinner'
import Drawer from '../../components/ui/Drawer'
import { markdownComponents } from '../../components/ui/markdownComponents'
import { parseGistFilename } from '../../utils/gistFilename'
import { getErrorMessage, isAbortError } from '../../utils/error'

interface GistViewerProps {
  isOpen: boolean
  onClose: () => void
}

export default function GistViewer({ isOpen, onClose }: GistViewerProps) {
  const gistToken = useAtomValue(gistTokenAtom)
  const [files, setFiles] = useState<GistFile[]>([])
  const [selectedFile, setSelectedFile] = useState<GistFile | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isMountedRef = useRef(true)
  const requestIdRef = useRef(0)
  const abortControllerRef = useRef<AbortController | null>(null)
  const rafIdsRef = useRef<Set<number>>(new Set())
  const backButtonRef = useRef<HTMLButtonElement | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const lastSelectedFilenameRef = useRef<string | null>(null)
  const fileButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

  const cancelPendingRafs = () => {
    for (const id of rafIdsRef.current) {
      cancelAnimationFrame(id)
    }
    rafIdsRef.current.clear()
  }

  const scheduleRaf = (fn: () => void) => {
    const id = requestAnimationFrame(() => {
      rafIdsRef.current.delete(id)
      fn()
    })
    rafIdsRef.current.add(id)
  }

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      abortControllerRef.current?.abort()
      cancelPendingRafs()
    }
  }, [])

  const handleClose = () => {
    requestIdRef.current++
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
    cancelPendingRafs()
    onClose()
  }

  const handleSelectFile = (file: GistFile) => {
    lastSelectedFilenameRef.current = file.filename
    setSelectedFile(file)
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0
    }
    scheduleRaf(() => {
      backButtonRef.current?.focus()
    })
  }

  const handleBackToList = () => {
    const prevFilename = lastSelectedFilenameRef.current
    lastSelectedFilenameRef.current = null
    setSelectedFile(null)
    scheduleRaf(() => {
      const target = prevFilename ? fileButtonRefs.current.get(prevFilename) : undefined
      if (target) {
        target.focus()
      } else {
        scrollContainerRef.current?.focus()
      }
    })
  }

  const loadFiles = async () => {
    const reqId = ++requestIdRef.current
    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller
    setIsLoading(true)
    setError(null)
    try {
      const fetchedFiles = await getGistFiles(gistToken, controller.signal)
      if (!isMountedRef.current || reqId !== requestIdRef.current) return

      fetchedFiles.sort(
        (a, b) =>
          (parseGistFilename(b.filename)?.timestamp ?? 0) -
          (parseGistFilename(a.filename)?.timestamp ?? 0),
      )
      setFiles(fetchedFiles)
    } catch (err: unknown) {
      if (isAbortError(err)) return
      if (!isMountedRef.current || reqId !== requestIdRef.current) return
      setError(getErrorMessage(err, 'Failed to load Gist files'))
    } finally {
      if (isMountedRef.current && reqId === requestIdRef.current) {
        setIsLoading(false)
      }
    }
  }

  const handleBeforeEnter = () => {
    lastSelectedFilenameRef.current = null
    setSelectedFile(null)
    void loadFiles()
  }

  const renderContent = () => {
    if (isLoading) {
      return (
        <div
          className="flex items-center justify-center h-32"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <Spinner /> <span className="ml-2 text-gray-400">Loading history...</span>
        </div>
      )
    }

    if (error) {
      return (
        <div className="text-red-400 p-4 bg-red-900/20 rounded" role="alert">
          <p>Error: {error}</p>
          <button
            type="button"
            onClick={loadFiles}
            className="mt-2 min-h-[24px] py-1 px-2 inline-flex items-center text-sm text-blue-400 hover:text-blue-300 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
          >
            Try again
          </button>
        </div>
      )
    }

    if (selectedFile) {
      return (
        <div className="prose prose-invert max-w-none">
          {selectedFile.truncated && (
            <div
              role="note"
              className="not-prose mb-4 p-3 rounded border border-yellow-700 bg-yellow-900/20 text-yellow-200 text-xs"
            >
              This file was truncated by GitHub due to its size. Open the Gist on GitHub to view the
              full content.
            </div>
          )}
          <Markdown components={markdownComponents}>{selectedFile.content}</Markdown>
        </div>
      )
    }

    if (files.length > 0) {
      return (
        <div className="flex flex-col gap-2">
          {files.map((file) => {
            const parsed = parseGistFilename(file.filename)
            const keys = parsed ? parsed.keys : file.filename
            return (
              <button
                type="button"
                key={file.filename}
                ref={(el) => {
                  if (el) {
                    fileButtonRefs.current.set(file.filename, el)
                  } else {
                    fileButtonRefs.current.delete(file.filename)
                  }
                }}
                onClick={() => handleSelectFile(file)}
                className="text-left p-3 rounded bg-[#333333] hover:bg-[#444444] transition-colors border border-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 min-w-0"
              >
                <div className="font-medium text-blue-300 mb-1 line-clamp-2 break-words min-w-0">
                  {keys}
                </div>
                {parsed && (
                  <div className="text-xs text-gray-300 flex items-center gap-1 min-w-0">
                    <ClockIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="break-words min-w-0">{parsed.dateStr}</span>
                  </div>
                )}
              </button>
            )
          })}
        </div>
      )
    }

    return (
      <div
        className="flex flex-col items-center justify-center py-12 px-4 text-center"
        role="status"
        aria-live="polite"
      >
        <div className="bg-gray-800/50 rounded-full p-4 mb-4">
          <ClipboardDocumentIcon className="h-8 w-8 text-gray-400" aria-hidden="true" />
        </div>
        <h3 className="text-lg font-medium text-gray-300 mb-2">No AI history found</h3>
        <p className="text-sm text-gray-400 max-w-sm mb-6">
          You haven't saved any AI analyses to this Gist yet. Select biomarkers, ask AI, and save
          the results to see them here.
        </p>
        <button
          type="button"
          onClick={handleClose}
          className="px-4 py-2 bg-gray-700 text-white text-sm font-medium rounded hover:bg-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors"
        >
          Return to Dashboard
        </button>
      </div>
    )
  }

  return (
    <Drawer
      open={isOpen}
      onClose={handleClose}
      title={selectedFile ? 'Analysis Details' : 'AI History'}
      panelClassName="w-full max-w-3xl bg-[#222222] text-dark-text p-6 border-l border-gray-700 flex flex-col"
      headerClassName="text-lg font-medium leading-6 mb-4 pb-2 border-b border-gray-700 flex justify-between items-center shrink-0 gap-2"
      headerLeading={
        selectedFile ? (
          <button
            ref={backButtonRef}
            type="button"
            onClick={handleBackToList}
            className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-gray-400 hover:text-white mr-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded shrink-0"
            aria-label="Back to list"
            title="Back to list"
          >
            <ArrowLeftIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : undefined
      }
      beforeEnter={handleBeforeEnter}
      afterLeave={() => {
        setSelectedFile(null)
        setIsLoading(false)
      }}
    >
      <div
        ref={scrollContainerRef}
        tabIndex={0}
        className="flex-1 overflow-y-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
      >
        {renderContent()}
      </div>
    </Drawer>
  )
}
