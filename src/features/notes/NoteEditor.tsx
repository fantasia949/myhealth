import { useState, useCallback, useRef, useEffect } from 'react'
import { DocumentTextIcon, CheckIcon, ArrowTopRightOnSquareIcon } from '@heroicons/react/24/outline'
import { useAtomValue } from 'jotai'
import { gistTokenAtom } from '../../atom/dataAtom'
import { fetchQuickNote, saveQuickNote } from '../../service/gist'
import { Spinner } from '../../components/ui/Spinner'
import Drawer from '../../components/ui/Drawer'
import { QUICK_NOTE_GIST_URL } from '../../config/gist'
import { getErrorMessage, isAbortError } from '../../utils/error'

interface NoteEditorProps {
  isOpen: boolean
  onClose: () => void
}

export default function NoteEditor({ isOpen, onClose }: NoteEditorProps) {
  const gistToken = useAtomValue(gistTokenAtom)
  const [noteContent, setNoteContent] = useState<string>('')
  const [isTruncated, setIsTruncated] = useState<boolean>(false)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [isDirty, setIsDirty] = useState<boolean>(false)
  const [status, setStatus] = useState<{
    type: 'success' | 'error' | 'warning'
    message: string
    action?: 'save'
  } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [confirmDiscardReload, setConfirmDiscardReload] = useState(false)
  const isMountedRef = useRef(true)
  const loadRequestIdRef = useRef(0)
  const saveRequestIdRef = useRef(0)
  const loadAbortRef = useRef<AbortController | null>(null)
  const saveAbortRef = useRef<AbortController | null>(null)
  const saveCancelledOnCloseRef = useRef(false)
  const savedContentRef = useRef<string>('')
  const latestContentRef = useRef<string>('')
  const isDirtyRef = useRef(false)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const cancelDiscardBtnRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      loadAbortRef.current?.abort()
      saveAbortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (!isDirty) return
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty])

  const handleClose = useCallback(() => {
    if (isSaving) {
      saveCancelledOnCloseRef.current = true
    }
    loadRequestIdRef.current++
    saveRequestIdRef.current++
    loadAbortRef.current?.abort()
    loadAbortRef.current = null
    saveAbortRef.current?.abort()
    saveAbortRef.current = null
    setConfirmDiscardReload(false)
    onClose()
  }, [isSaving, onClose])

  const loadNote = useCallback(async () => {
    const reqId = ++loadRequestIdRef.current
    saveRequestIdRef.current++
    loadAbortRef.current?.abort()
    saveAbortRef.current?.abort()
    const controller = new AbortController()
    loadAbortRef.current = controller
    saveCancelledOnCloseRef.current = false
    setIsSaving(false)
    setIsLoading(true)
    setStatus(null)
    setLoadError(null)
    setConfirmDiscardReload(false)
    try {
      const { content, truncated } = await fetchQuickNote(
        gistToken,
        undefined,
        undefined,
        controller.signal,
      )
      if (!isMountedRef.current || reqId !== loadRequestIdRef.current) return
      savedContentRef.current = content
      latestContentRef.current = content
      isDirtyRef.current = false
      setIsDirty(false)
      setLoadError(null)
      setIsTruncated(truncated)
      setNoteContent(content)
      if (truncated) {
        setStatus({
          type: 'warning',
          message:
            'This note is too large for GitHub to return inline and is truncated. Saving is disabled to prevent overwriting the full note — edit it directly on GitHub.',
        })
      }
    } catch (err: unknown) {
      if (isAbortError(err)) return
      if (!isMountedRef.current || reqId !== loadRequestIdRef.current) return
      console.error('Error loading note:', err)
      setLoadError(getErrorMessage(err, 'Failed to load note from Gist'))
    } finally {
      if (isMountedRef.current && reqId === loadRequestIdRef.current) {
        setIsLoading(false)
      }
    }
  }, [gistToken])

  const handleRetryLoad = useCallback(() => {
    if (isDirtyRef.current) {
      setConfirmDiscardReload(true)
      requestAnimationFrame(() => cancelDiscardBtnRef.current?.focus())
      return
    }
    void loadNote()
  }, [loadNote])

  const handleBeforeEnter = useCallback(() => {
    setConfirmDiscardReload(false)
    if (saveCancelledOnCloseRef.current) {
      saveCancelledOnCloseRef.current = false
      setStatus({
        type: 'warning',
        message:
          'Previous save was cancelled when the editor closed. Save again to persist changes.',
      })
    } else {
      setStatus((prev) => (isTruncated && prev?.type === 'warning' ? prev : null))
    }
    if (!isDirtyRef.current) {
      void loadNote()
    }
  }, [isTruncated, loadNote])

  const handleSave = async () => {
    if (loadError) {
      setStatus({
        type: 'error',
        message: 'Saving is disabled until the existing note loads successfully.',
      })
      return
    }
    if (isTruncated) {
      setStatus({
        type: 'warning',
        message: 'Saving is disabled because the loaded note is truncated.',
      })
      return
    }
    const trimmedToken = gistToken?.trim()
    if (!trimmedToken) {
      setStatus({
        type: 'error',
        message:
          'Gist Token is missing. Please enter your Gist Token in the input field at the bottom of the page.',
      })
      return
    }

    const reqId = ++saveRequestIdRef.current
    saveAbortRef.current?.abort()
    const controller = new AbortController()
    saveAbortRef.current = controller
    saveCancelledOnCloseRef.current = false
    setIsSaving(true)
    setStatus(null)

    try {
      const contentToSave = latestContentRef.current
      await saveQuickNote(contentToSave, trimmedToken, undefined, undefined, controller.signal)
      if (!isMountedRef.current || reqId !== saveRequestIdRef.current) return
      savedContentRef.current = contentToSave
      setLoadError(null)
      const hasNewerEdits = latestContentRef.current !== contentToSave
      isDirtyRef.current = hasNewerEdits
      setIsDirty(hasNewerEdits)
      if (hasNewerEdits) {
        setStatus({
          type: 'warning',
          message: 'Earlier version saved, but newer edits are still unsaved.',
        })
      } else {
        setStatus({
          type: 'success',
          message: 'Note saved to Gist successfully!',
        })
      }
    } catch (err: unknown) {
      if (isAbortError(err)) return
      if (!isMountedRef.current || reqId !== saveRequestIdRef.current) return
      console.error('Error saving note:', err)
      setStatus({
        type: 'error',
        message: getErrorMessage(err, 'Failed to save note to Gist'),
        action: 'save',
      })
    } finally {
      if (isMountedRef.current && reqId === saveRequestIdRef.current) {
        setIsSaving(false)
      }
    }
  }

  const saveDisabled = isSaving || isLoading || isTruncated || !!loadError
  const saveTitle = loadError
    ? 'Disabled until the existing note finishes loading successfully'
    : isTruncated
      ? 'Disabled because the loaded note is truncated'
      : 'Save note to Gist'
  const describedByIds =
    [loadError ? 'note-load-error' : null, status ? 'note-status-banner' : null]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <Drawer
      open={isOpen}
      onClose={handleClose}
      title="Quick Notes"
      closeLabel="Close note editor"
      backdropClassName="fixed inset-0 bg-black/60 backdrop-blur-sm"
      panelClassName="w-screen max-w-md bg-[#222222] text-dark-text p-6 shadow-2xl border-l border-gray-700 flex flex-col"
      headerClassName="text-lg font-bold pb-3 border-b border-gray-700 flex justify-between items-center shrink-0 gap-2 text-white"
      headerLeading={
        <DocumentTextIcon className="h-5 w-5 text-blue-400 shrink-0" aria-hidden="true" />
      }
      headerActions={
        <div className="flex items-center gap-2">
          {isDirty && (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-900/50 border border-amber-700 text-amber-200">
              Unsaved
            </span>
          )}
          <a
            href={QUICK_NOTE_GIST_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center p-1 text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded transition-colors"
            aria-label="View Gist on GitHub"
            title="View Gist on GitHub"
          >
            <ArrowTopRightOnSquareIcon className="h-5 w-5" aria-hidden="true" />
          </a>
        </div>
      }
      initialFocus={textareaRef}
      beforeEnter={handleBeforeEnter}
      afterLeave={() => {
        loadRequestIdRef.current++
        saveRequestIdRef.current++
        loadAbortRef.current?.abort()
        saveAbortRef.current?.abort()
        setIsLoading(false)
        setIsSaving(false)
        setConfirmDiscardReload(false)
        if (!saveCancelledOnCloseRef.current) {
          setStatus((prev) => (isTruncated && prev?.type === 'warning' ? prev : null))
        }
      }}
    >
      {/* Load Error Banner */}
      {loadError && (
        <div
          id="note-load-error"
          className="mt-3 p-2.5 rounded text-xs flex flex-col gap-2 shrink-0 bg-red-900/30 border border-red-700 text-red-300"
          role="alert"
        >
          <div className="flex items-center justify-between gap-2">
            <span>{loadError}</span>
            {!confirmDiscardReload && (
              <button
                type="button"
                onClick={handleRetryLoad}
                className="min-h-[24px] shrink-0 underline text-red-200 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded px-2 py-1"
              >
                Retry
              </button>
            )}
          </div>
          {confirmDiscardReload && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-red-800/70 pt-2">
              <span className="text-red-200">Discard unsaved draft and reload?</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  ref={cancelDiscardBtnRef}
                  type="button"
                  onClick={() => setConfirmDiscardReload(false)}
                  className="min-h-[24px] px-2 py-1 rounded border border-gray-600 text-gray-200 hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void loadNote()}
                  className="min-h-[24px] px-2 py-1 rounded bg-red-700 text-white hover:bg-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
                >
                  Discard &amp; Reload
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Status Banner */}
      {status && (
        <div
          id="note-status-banner"
          className={`mt-3 p-2.5 rounded text-xs flex items-center justify-between shrink-0 ${
            status.type === 'error'
              ? 'bg-red-900/30 border border-red-700 text-red-300'
              : status.type === 'warning'
                ? 'bg-amber-900/30 border border-amber-700 text-amber-200'
                : 'bg-green-900/30 border border-green-700 text-green-300'
          }`}
          role={status.type === 'error' ? 'alert' : 'status'}
        >
          <span>{status.message}</span>
          {status.type === 'error' && status.action === 'save' && !loadError && (
            <button
              type="button"
              onClick={handleSave}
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
            aria-busy="true"
          >
            <Spinner />
            <span className="ml-2 text-sm text-gray-400">Loading note from Gist...</span>
          </div>
        ) : (
          <textarea
            ref={textareaRef}
            aria-label="Quick notes content"
            aria-describedby={describedByIds}
            value={noteContent}
            readOnly={isTruncated}
            onChange={(e) => {
              const nextVal = e.target.value
              latestContentRef.current = nextVal
              const dirty = nextVal !== savedContentRef.current
              isDirtyRef.current = dirty
              setIsDirty(dirty)
              setNoteContent(nextVal)
              setConfirmDiscardReload(false)
              setStatus((prev) => (prev?.type === 'success' ? null : prev))
            }}
            placeholder="Type your quick notes here..."
            className="w-full flex-1 p-3 bg-gray-900/80 border border-gray-700 rounded-lg text-sm text-white placeholder-gray-400 resize-none focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent font-mono leading-relaxed read-only:opacity-75"
          />
        )}
      </div>

      {/* Footer Actions */}
      <div className="pt-3 border-t border-gray-700 flex items-center justify-end gap-3 shrink-0">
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
          disabled={saveDisabled}
          aria-busy={isSaving}
          className="px-4 py-2 bg-accent text-white rounded-lg text-xs font-semibold hover:bg-accent/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 transition-all shadow-sm shadow-accent/20"
          title={saveTitle}
        >
          {isSaving ? (
            <>
              <Spinner />
              <span>Saving...</span>
            </>
          ) : status?.type === 'success' ? (
            <>
              <CheckIcon className="h-4 w-4" aria-hidden="true" />
              <span>Saved</span>
            </>
          ) : (
            <span>Save</span>
          )}
        </button>
      </div>
    </Drawer>
  )
}
