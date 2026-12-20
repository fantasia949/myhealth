import { GistFile } from './gist.types'
import { AI_RESULTS_GIST_ID, QUICK_NOTE_FILENAME, QUICK_NOTE_GIST_ID } from '../config/gist'
import { createTimeoutController } from '../utils/fetchTimeout'
import { isAbortError } from '../utils/error'

interface GistApiFile {
  filename?: unknown
  content?: unknown
  truncated?: unknown
}

interface GistApiResponse {
  html_url?: unknown
  files?: Record<string, GistApiFile | undefined>
}

async function parseGistJson(response: Response, action: string): Promise<GistApiResponse> {
  try {
    const parsed: unknown = await response.json()
    if (!parsed || typeof parsed !== 'object') {
      throw new Error(`${action}: Invalid JSON response from GitHub.`)
    }
    return parsed as GistApiResponse
  } catch (err) {
    if (isAbortError(err)) throw err
    if (err instanceof Error && err.message.startsWith(`${action}:`)) throw err
    throw new Error(`${action}: Invalid JSON response from GitHub.`)
  }
}

async function formatGistError(action: string, response: Response): Promise<string> {
  let detail = response.statusText
  try {
    const errBody: unknown = await response.json()
    if (
      typeof errBody === 'object' &&
      errBody !== null &&
      'message' in errBody &&
      typeof (errBody as { message?: unknown }).message === 'string' &&
      (errBody as { message: string }).message
    ) {
      detail = (errBody as { message: string }).message
    }
  } catch (err) {
    if (isAbortError(err)) throw err
    // Ignore non-JSON error body
  }
  const statusPart = response.status ? `${response.status}` : ''
  const suffix = [statusPart, detail].filter(Boolean).join(' ')
  return suffix ? `${action}: ${suffix}` : action
}

export async function createGist(
  content: string,
  token: string,
  keys: string,
  signal?: AbortSignal,
): Promise<string> {
  const trimmedToken = token.trim()
  if (!trimmedToken) {
    throw new Error('Gist token is required to create a gist.')
  }
  const prefix = 'biomarker'
  const sanitizedKeys =
    (keys.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'analysis')
      .slice(0, 120)
      .replace(/_+$/g, '') || 'analysis'
  const fileName = `${prefix}_${sanitizedKeys}_${Date.now()}.md`
  const timeout = createTimeoutController(signal)
  try {
    const response = await fetch(
      `https://api.github.com/gists/${encodeURIComponent(AI_RESULTS_GIST_ID)}`,
      {
        method: 'PATCH',
        signal: timeout.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          Authorization: `Bearer ${trimmedToken}`,
        },
        body: JSON.stringify({
          description: 'BioMarker AI Result',
          files: {
            [fileName]: {
              content,
            },
          },
        }),
      },
    )

    if (!response.ok) {
      throw new Error(await formatGistError('Failed to create gist', response))
    }

    const data = await parseGistJson(response, 'Failed to create gist')
    const htmlUrl = typeof data?.html_url === 'string' ? data.html_url : ''
    try {
      const parsedUrl = new URL(htmlUrl)
      if (
        parsedUrl.origin !== 'https://gist.github.com' ||
        parsedUrl.username !== '' ||
        parsedUrl.password !== ''
      ) {
        throw new Error('Unexpected URL')
      }
      return parsedUrl.href
    } catch {
      throw new Error('Failed to create gist: Invalid URL returned by GitHub.')
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && timeout.isTimedOut()) {
      throw new Error('Failed to create gist: Request timed out.')
    }
    throw err
  } finally {
    timeout.cleanup()
  }
}

export async function getGistFiles(
  token?: string | null,
  signal?: AbortSignal,
): Promise<GistFile[]> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  const trimmedToken = token?.trim()
  if (trimmedToken) {
    headers.Authorization = `Bearer ${trimmedToken}`
  }

  const timeout = createTimeoutController(signal)
  try {
    const response = await fetch(
      `https://api.github.com/gists/${encodeURIComponent(AI_RESULTS_GIST_ID)}`,
      {
        method: 'GET',
        signal: timeout.signal,
        headers,
      },
    )

    if (!response.ok) {
      throw new Error(await formatGistError('Failed to fetch gist files', response))
    }

    const data = await parseGistJson(response, 'Failed to fetch gist files')
    if (!data?.files || typeof data.files !== 'object') return []

    return Object.values(data.files)
      .filter(
        (file): file is { filename: string; content?: string | null; truncated?: boolean } =>
          !!file &&
          typeof file === 'object' &&
          typeof (file as { filename?: unknown }).filename === 'string',
      )
      .map((file) => ({
        filename: file.filename,
        content: typeof file.content === 'string' ? file.content : '',
        truncated: file.truncated === true,
      }))
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && timeout.isTimedOut()) {
      throw new Error('Failed to fetch gist files: Request timed out.')
    }
    throw err
  } finally {
    timeout.cleanup()
  }
}

export async function fetchQuickNote(
  token?: string | null,
  gistId = QUICK_NOTE_GIST_ID,
  filename = QUICK_NOTE_FILENAME,
  signal?: AbortSignal,
): Promise<{ content: string; truncated: boolean }> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  const trimmedToken = token?.trim()
  if (trimmedToken) {
    headers.Authorization = `Bearer ${trimmedToken}`
  }

  const timeout = createTimeoutController(signal)
  try {
    const response = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: 'GET',
      signal: timeout.signal,
      headers,
    })

    if (!response.ok) {
      throw new Error(await formatGistError('Failed to fetch note', response))
    }

    const data = await parseGistJson(response, 'Failed to fetch note')
    const fileObj = data?.files?.[filename]
    if (!fileObj) {
      return { content: '', truncated: false }
    }
    if (fileObj.truncated === true) {
      return {
        content: typeof fileObj.content === 'string' ? fileObj.content : '',
        truncated: true,
      }
    }
    if (fileObj.content === ' ') {
      return { content: '', truncated: false }
    }
    return { content: typeof fileObj.content === 'string' ? fileObj.content : '', truncated: false }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && timeout.isTimedOut()) {
      throw new Error('Failed to fetch note: Request timed out.')
    }
    throw err
  } finally {
    timeout.cleanup()
  }
}

export async function saveQuickNote(
  content: string,
  token: string,
  gistId = QUICK_NOTE_GIST_ID,
  filename = QUICK_NOTE_FILENAME,
  signal?: AbortSignal,
): Promise<void> {
  const trimmedToken = token.trim()
  if (!trimmedToken) {
    throw new Error('Gist token is required to save notes.')
  }

  const timeout = createTimeoutController(signal)
  try {
    const response = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: 'PATCH',
      signal: timeout.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        Authorization: `Bearer ${trimmedToken}`,
      },
      body: JSON.stringify({
        description: 'Quick Notes',
        files: {
          [filename]: {
            content: content === '' ? ' ' : content,
          },
        },
      }),
    })

    if (!response.ok) {
      throw new Error(await formatGistError('Failed to save note', response))
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && timeout.isTimedOut()) {
      throw new Error('Failed to save note: Request timed out.')
    }
    throw err
  } finally {
    timeout.cleanup()
  }
}
