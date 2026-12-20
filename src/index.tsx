import React from 'react'
import { createRoot } from 'react-dom/client'
import ErrorBoundary from './components/ui/ErrorBoundary'
import App from './App'

const container = document.getElementById('root')

// Reload once when an updated service worker takes control so open tabs do not
// request evicted lazy JS chunks from the previous deployment.
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  let reloading = false
  let hadController = Boolean(navigator.serviceWorker.controller)
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true
      return
    }
    if (reloading) return
    reloading = true
    window.location.reload()
  })
}

if (container) {
  const root = createRoot(container)

  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        <React.Suspense
          fallback={
            <div
              role="status"
              aria-live="polite"
              aria-busy="true"
              className="min-h-screen bg-[#111111] text-gray-300 flex items-center justify-center text-sm"
            >
              Loading dashboard...
            </div>
          }
        >
          <App />
        </React.Suspense>
      </ErrorBoundary>
    </React.StrictMode>,
  )
} else {
  throw new Error(
    "Root element with ID 'root' was not found in the document. Unable to mount the React application.",
  )
}
