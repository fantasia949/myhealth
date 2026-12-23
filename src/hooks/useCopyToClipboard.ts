import { useCallback, useEffect, useRef, useState } from 'react'

interface UseCopyToClipboardOptions {
  key: string
  unavailableMessage?: string
  failureMessage?: string
  resetMs?: number
}

export function useCopyToClipboard({
  key,
  unavailableMessage = 'Clipboard access is unavailable in this browser.',
  failureMessage = 'Failed to copy to clipboard.',
  resetMs = 2000,
}: UseCopyToClipboardOptions) {
  const [copiedFor, setCopiedFor] = useState<string | null>(null)
  const [copyError, setCopyError] = useState<{ key: string; message: string } | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isMountedRef = useRef(true)
  const copyRequestIdRef = useRef(0)

  useEffect(() => {
    isMountedRef.current = true
    copyRequestIdRef.current++
    return () => {
      isMountedRef.current = false
      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [])

  const reset = useCallback(() => {
    copyRequestIdRef.current++
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setCopiedFor(null)
    setCopyError(null)
  }, [])

  const copy = useCallback(
    (getText: string | (() => string), overrideKey?: string) => {
      const reqId = ++copyRequestIdRef.current
      const keyAtClick = overrideKey ?? key
      if (timerRef.current) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
      setCopiedFor(null)
      setCopyError(null)
      if (!navigator.clipboard?.writeText) {
        setCopyError({ key: keyAtClick, message: unavailableMessage })
        return
      }
      let text: string
      try {
        text = typeof getText === 'function' ? getText() : getText
      } catch (err) {
        console.error('Failed to prepare clipboard text:', err)
        if (isMountedRef.current && reqId === copyRequestIdRef.current) {
          setCopyError({ key: keyAtClick, message: failureMessage })
        }
        return
      }
      navigator.clipboard
        .writeText(text)
        .then(() => {
          if (!isMountedRef.current || reqId !== copyRequestIdRef.current) return
          setCopiedFor(keyAtClick)
          if (timerRef.current) clearTimeout(timerRef.current)
          timerRef.current = setTimeout(() => {
            timerRef.current = null
            if (isMountedRef.current && reqId === copyRequestIdRef.current) {
              setCopiedFor(null)
            }
          }, resetMs)
        })
        .catch((err) => {
          console.error('Failed to copy to clipboard:', err)
          if (isMountedRef.current && reqId === copyRequestIdRef.current) {
            setCopyError({ key: keyAtClick, message: failureMessage })
          }
        })
    },
    [key, unavailableMessage, failureMessage, resetMs],
  )

  return {
    isCopied: !!key && copiedFor === key,
    copyError: key && copyError?.key === key ? copyError.message : null,
    copy,
    reset,
  }
}
