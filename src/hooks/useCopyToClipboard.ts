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

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const reset = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setCopiedFor(null)
    setCopyError(null)
  }, [])

  const copy = useCallback(
    (getText: string | (() => string), overrideKey?: string) => {
      const keyAtClick = overrideKey ?? key
      setCopyError(null)
      if (!navigator.clipboard?.writeText) {
        setCopyError({ key: keyAtClick, message: unavailableMessage })
        return
      }
      const text = typeof getText === 'function' ? getText() : getText
      navigator.clipboard
        .writeText(text)
        .then(() => {
          if (!isMountedRef.current) return
          setCopiedFor(keyAtClick)
          if (timerRef.current) clearTimeout(timerRef.current)
          timerRef.current = setTimeout(() => {
            if (isMountedRef.current) setCopiedFor(null)
          }, resetMs)
        })
        .catch((err) => {
          console.error('Failed to copy to clipboard:', err)
          if (isMountedRef.current) {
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
