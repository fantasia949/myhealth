import { Fragment, useState, useRef, useEffect } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import {
  XMarkIcon,
  ArrowLeftIcon,
  ClockIcon,
  ClipboardDocumentIcon,
} from '@heroicons/react/24/outline'
import Markdown from 'react-markdown'
import { useAtomValue } from 'jotai'
import { gistTokenAtom } from '../../atom/dataAtom'
import { getGistFiles } from '../../service/gist'
import { GistFile } from '../../service/gist.types'
import { Spinner } from '../../components/ui/Spinner'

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
    scheduleRaf(() => {
      backButtonRef.current?.focus()
    })
  }

  const handleBackToList = () => {
    const prevFilename = lastSelectedFilenameRef.current
    lastSelectedFilenameRef.current = null
    setSelectedFile(null)
    scheduleRaf(() => {
      if (prevFilename) {
        fileButtonRefs.current.get(prevFilename)?.focus()
      }
    })
  }

  const getTimestamp = (filename: string): number => {
    const match = filename.match(/^(?:biomarker_)?.*_(\d+)\.md$/)
    if (match) {
      const numStr = match[1]
      if (numStr.length === 8) {
        // YYYYMMDD format
        const year = parseInt(numStr.substring(0, 4), 10)
        const month = parseInt(numStr.substring(4, 6), 10) - 1 // 0-indexed
        const day = parseInt(numStr.substring(6, 8), 10)
        return new Date(year, month, day).getTime()
      } else {
        // Standard Date.now() timestamp
        return parseInt(numStr, 10)
      }
    }
    return 0 // Fallback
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

      // Sort by parsed timestamp descending (newest first)
      fetchedFiles.sort((a, b) => getTimestamp(b.filename) - getTimestamp(a.filename))
      setFiles(fetchedFiles)
    } catch (err: any) {
      if (err?.name === 'AbortError') return
      if (!isMountedRef.current || reqId !== requestIdRef.current) return
      setError(err.message || 'Failed to load Gist files')
    } finally {
      if (isMountedRef.current && reqId === requestIdRef.current) {
        setIsLoading(false)
      }
    }
  }

  const formatFilename = (filename: string) => {
    // Expected format: biomarker_KEYS_timestamp.md or KEYS_timestamp.md
    // Handle either YYYYMMDD string or standard JS timestamp
    const match = filename.match(/^(?:biomarker_)?(.*)_(\d+)\.md$/)
    if (match) {
      const keys = match[1].replace(/_/g, ', ')
      const numStr = match[2]
      let dateStr = ''

      if (numStr.length === 8) {
        // YYYYMMDD format
        const year = numStr.substring(0, 4)
        const month = numStr.substring(4, 6)
        const day = numStr.substring(6, 8)
        dateStr = `${year}-${month}-${day}`
      } else {
        // Standard Date.now() timestamp
        const date = new Date(parseInt(numStr, 10))
        dateStr = date.toLocaleDateString() + ' ' + date.toLocaleTimeString()
      }

      return { keys, dateStr, isParsed: true }
    }
    return { keys: filename, dateStr: '', isParsed: false }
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
        <div className="text-red-400 p-4 bg-red-900/20 rounded">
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
          <Markdown>{selectedFile.content}</Markdown>
        </div>
      )
    }

    if (files.length > 0) {
      return (
        <div className="flex flex-col gap-2">
          {files.map((file) => {
            const { keys, dateStr, isParsed } = formatFilename(file.filename)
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
                className="text-left p-3 rounded bg-[#333333] hover:bg-[#444444] transition-colors border border-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <div className="font-medium text-blue-400 mb-1 line-clamp-2">{keys}</div>
                <div className="text-xs text-gray-400 flex items-center gap-1">
                  <ClockIcon className="h-3 w-3" aria-hidden="true" />
                  {isParsed ? dateStr : file.filename}
                </div>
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
    <Transition
      appear
      show={isOpen}
      as={Fragment}
      beforeEnter={loadFiles}
      afterLeave={() => {
        setSelectedFile(null)
        setIsLoading(false)
      }}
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
                  className="flex justify-between items-center text-lg font-medium leading-6 mb-4 pb-2 border-b border-gray-700 shrink-0"
                >
                  <div className="flex items-center gap-2">
                    {selectedFile && (
                      <button
                        ref={backButtonRef}
                        type="button"
                        onClick={handleBackToList}
                        className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-gray-400 hover:text-white mr-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                        aria-label="Back to list"
                        title="Back to list"
                      >
                        <ArrowLeftIcon className="h-5 w-5" aria-hidden="true" />
                      </button>
                    )}
                    <span>{selectedFile ? 'Analysis Details' : 'AI History'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
                    aria-label="Close dialog"
                    title="Close dialog"
                  >
                    <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                  </button>
                </Dialog.Title>

                <div className="flex-1 overflow-y-auto">{renderContent()}</div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}
