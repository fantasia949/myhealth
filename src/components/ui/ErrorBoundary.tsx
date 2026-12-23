import { Component, type ErrorInfo, type ReactNode } from 'react'

type ErrorBoundaryProps = {
  children: ReactNode
  variant?: 'fullscreen' | 'inline'
  fallback?: ReactNode
  onReset?: () => void
  resetLabel?: string
}

type ErrorBoundaryState = {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      error: error instanceof Error ? error : null,
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught application error:', error, info.componentStack)
  }

  handleReload = () => {
    window.location.reload()
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null })
    this.props.onReset?.()
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback !== undefined) {
        return this.props.fallback
      }
      if (this.props.variant === 'inline') {
        return (
          <div
            role="alert"
            className="my-2 p-4 rounded-lg border border-red-800/70 bg-red-950/80 text-red-100 flex flex-wrap items-center justify-between gap-3 text-sm"
          >
            <div className="min-w-0">
              <p className="font-semibold">Unable to load this section</p>
              <p className="text-xs text-red-200/90 mt-0.5 break-words">
                {this.state.error?.message || 'An unexpected error occurred.'}
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleRetry}
              className="min-h-[24px] px-3 py-1.5 rounded bg-red-800 hover:bg-red-700 text-white text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 shrink-0"
            >
              {this.props.resetLabel ?? 'Retry'}
            </button>
          </div>
        )
      }
      return (
        <div
          role="alert"
          className="min-h-screen bg-[#111111] text-white flex flex-col items-center justify-center p-6 text-center"
        >
          <h1 className="text-xl font-semibold mb-2">Something went wrong</h1>
          <p className="text-sm text-gray-300 max-w-md mb-6">
            {this.state.error?.message ||
              'An unexpected error occurred while loading the dashboard.'}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            Reload page
          </button>
        </div>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
