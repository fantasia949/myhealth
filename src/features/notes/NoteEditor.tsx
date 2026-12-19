import { Fragment, useState, useCallback, useRef, useEffect } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import {
  XMarkIcon,
  DocumentTextIcon,
  CheckIcon,
  ArrowTopRightOnSquareIcon,
} from '@heroicons/react/24/outline'
import { useAtomValue } from 'jotai'
import { gistTokenAtom } from '../../atom/dataAtom'
import { fetchQuickNote, saveQuickNote } from '../../service/gist'
import { Spinner } from '../../components/ui/Spinner'
import { QUICK_NOTE_GIST_URL } from '../../config/gist'

interface NoteEditorProps {
  isOpen: boolean
  onClose: () => void
}

export default function NoteEditor({ isOpen, onClose }: NoteEditorProps) {
  const gistToken = useAtomValue(gistTokenAtom)
  const [noteContent, setNoteContent] = useState<string>('')
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [status, setStatus] = useState<{
    type: 'success' | 'error' | 'info'
    message: string
    action?: 'load' | 'save'
  } | null>(null)
  const isMountedRef = useRef(true)
  const loadRequestIdRef = useRef(0)
  const saveRequestIdRef = useRef(0)
  const loadAbortRef = useRef<AbortController | null>(null)
  const saveAbortRef = useRef<AbortController | null>(null)
  const savedContentRef = useRef<string>('')
  const latestContentRef = useRef<string>('')
  const isDirtyRef = useRef(false)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      loadAbortRef.current?.abort()
      saveAbortRef.current?.abort()
    }
  }, [])

  const handleClose = useCallback(() => {
    loadRequestIdRef.current++
    saveRequestIdRef.current++
    loadAbortRef.current?.abort()
    loadAbortRef.current = null
    saveAbortRef.current?.abort()
    saveAbortRef.current = null
    onClose()
  }, [onClose])

  const loadNote = useCallback(async () => {
    const reqId = ++loadRequestIdRef.current
    saveRequestIdRef.current++
    loadAbortRef.current?.abort()
    saveAbortRef.current?.abort()
    const controller = new AbortController()
    loadAbortRef.current = controller
    setIsSaving(false)
    setIsLoading(true)
    setStatus(null)
    try {
      const content = await fetchQuickNote(gistToken, undefined, undefined, controller.signal)
      if (!isMountedRef.current || reqId !== loadRequestIdRef.current) return
      savedContentRef.current = content
      latestContentRef.current = content
      isDirtyRef.current = false
      setNoteContent(content)
    } catch (err: any) {
      if (err?.name === 'AbortError') return
      if (!isMountedRef.current || reqId !== loadRequestIdRef.current) return
      console.error('Error loading note:', err)
      setStatus({
        type: 'error',
        message: err?.message || 'Failed to load note from Gist',
        action: 'load',
      })
    } finally {
      if (isMountedRef.current && reqId === loadRequestIdRef.current) {
        setIsLoading(false)
      }
    }
  }, [gistToken])

  const handleBeforeEnter = useCallback(() => {
    setStatus(null)
    if (!isDirtyRef.current) {
      void loadNote()
    }
  }, [loadNote])

  const handleSave = async () => {
    const trimmedToken = gistToken?.trim()
    if (!trimmedToken) {
      setStatus({
        type: 'error',
        message:
          'Gist Token is missing. Please enter your Gist Token in the input field at the bottom of the page.',
        action: 'save',
      })
      return
    }

    const reqId = ++saveRequestIdRef.current
    saveAbortRef.current?.abort()
    const controller = new AbortController()
    saveAbortRef.current = controller
    setIsSaving(true)
    setStatus(null)

    try {
      const contentToSave = latestContentRef.current
      await saveQuickNote(contentToSave, trimmedToken, undefined, undefined, controller.signal)
      if (!isMountedRef.current || reqId !== saveRequestIdRef.current) return
      savedContentRef.current = contentToSave
      isDirtyRef.current = latestContentRef.current !== contentToSave
      setStatus({
        type: 'success',
        message: 'Note saved to Gist successfully!',
      })
    } catch (err: any) {
      if (err?.name === 'AbortError') return
      if (!isMountedRef.current || reqId !== saveRequestIdRef.current) return
      console.error('Error saving note:', err)
      setStatus({
        type: 'error',
        message: err?.message || 'Failed to save note to Gist',
        action: 'save',
      })
    } finally {
      if (isMountedRef.current && reqId === saveRequestIdRef.current) {
        setIsSaving(false)
      }
    }
  }

  return (
    <Transition
      appear
      show={isOpen}
      as={Fragment}
      beforeEnter={handleBeforeEnter}
      afterLeave={() => {
        loadRequestIdRef.current++
        saveRequestIdRef.current++
        loadAbortRef.current?.abort()
        saveAbortRef.current?.abort()
        setIsLoading(false)
        setIsSaving(false)
        setStatus(null)
      }}
    >
      <Dialog as="div" className="relative z-50" onClose={handleClose}>
        {/* Dimming backdrop overlay */}
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-hidden">
          <div className="absolute inset-0 overflow-hidden">
            <div className="pointer-events-none fixed inset-y-0 right-0 flex max-w-full pl-10">
              <Transition.Child
                as={Fragment}
                enter="transform transition ease-in-out duration-500 sm:duration-700"
                enterFrom="translate-x-full"
                enterTo="translate-x-0"
                leave="transform transition ease-in-out duration-500 sm:duration-700"
                leaveFrom="translate-x-0"
                leaveTo="translate-x-full"
              >
                <Dialog.Panel className="pointer-events-auto flex flex-col w-screen max-w-md bg-[#222222] text-dark-text p-6 shadow-2xl h-dvh border-l border-gray-700">
                  {/* Header */}
                  <Dialog.Title
                    as="div"
                    className="flex justify-between items-center text-lg font-bold pb-3 border-b border-gray-700 shrink-0"
                  >
                    <div className="flex items-center gap-2 text-white">
                      <DocumentTextIcon className="h-5 w-5 text-blue-400" aria-hidden="true" />
                      <span>Quick Notes</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={QUICK_NOTE_GIST_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1 text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded transition-colors"
                        aria-label="View Gist on GitHub"
                        title="View Gist on GitHub"
                      >
                        <ArrowTopRightOnSquareIcon className="h-5 w-5" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={handleClose}
                        className="p-1 text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded transition-colors"
                        aria-label="Close note editor"
                        title="Close note editor"
                      >
                        <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                      </button>
                    </div>
                  </Dialog.Title>

                  {/* Status Banner */}
                  {status && (
                    <div
                      className={`mt-3 p-2.5 rounded text-xs flex items-center justify-between shrink-0 ${
                        status.type === 'error'
                          ? 'bg-red-900/30 border border-red-700 text-red-300'
                          : 'bg-green-900/30 border border-green-700 text-green-300'
                      }`}
                      role={status.type === 'error' ? 'alert' : 'status'}
                    >
                      <span>{status.message}</span>
                      {status.type === 'error' && (
                        <button
                          type="button"
                          onClick={status.action === 'save' ? handleSave : loadNote}
                          className="min-h-[24px] ml-2 underline text-red-200 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded px-2 py-1"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  )}

                  {/* Editor Body */}
                  <div className="flex-1 my-4 flex flex-col min-h-0">
                    {isLoading ? (
                      <div
                        className="flex-1 flex items-center justify-center bg-gray-900/50 rounded-lg border border-gray-800"
                        role="status"
                      >
                        <Spinner />
                        <span className="ml-2 text-sm text-gray-400">
                          Loading note from Gist...
                        </span>
                      </div>
                    ) : (
                      <textarea
                        aria-label="Quick notes content"
                        value={noteContent}
                        onChange={(e) => {
                          const nextVal = e.target.value
                          latestContentRef.current = nextVal
                          isDirtyRef.current = nextVal !== savedContentRef.current
                          setNoteContent(nextVal)
                          setStatus((prev) => (prev?.type === 'success' ? null : prev))
                        }}
                        placeholder="Type your quick notes here..."
                        className="w-full flex-1 p-3 bg-gray-900/80 border border-gray-700 rounded-lg text-sm text-white placeholder-gray-400 resize-none focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent font-mono leading-relaxed"
                      />
                    )}
                  </div>

                  {/* Footer Actions */}
                  <div className="pt-3 border-t border-gray-700 flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={handleClose}
                      className="px-4 py-2 text-xs font-medium text-gray-400 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={isSaving || isLoading}
                      className="px-4 py-2 bg-accent text-white rounded-lg text-xs font-semibold hover:bg-accent/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent transition-all shadow-sm shadow-accent/20"
                      title="Save note to Gist"
                    >
                      {(() => {
                        if (isSaving) {
                          return (
                            <>
                              <Spinner />
                              <span>Saving...</span>
                            </>
                          )
                        }
                        if (status?.type === 'success') {
                          return (
                            <>
                              <CheckIcon className="h-4 w-4" aria-hidden="true" />
                              <span>Saved</span>
                            </>
                          )
                        }
                        return <span>Save</span>
                      })()}
                    </button>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}
