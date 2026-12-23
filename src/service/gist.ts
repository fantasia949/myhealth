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
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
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
      !Array.isArray(errBody) &&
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

function buildGistHeaders(
  token?: string | null,
  includeJsonContentType = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json'
  }
  const trimmedToken = token?.trim()
  if (trimmedToken) {
    headers.Authorization = `Bearer ${trimmedToken}`
  }
  return headers
}

async function gistFetch<T>(
  action: string,
  gistId: string,
  init: Omit<RequestInit, 'signal'>,
  signal: AbortSignal | undefined,
  onSuccess: (response: Response) => Promise<T>,
): Promise<T> {
  const timeout = createTimeoutController(signal)
  try {
    const response = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      ...init,
      signal: timeout.signal,
    })
    if (!response.ok) {
      throw new Error(await formatGistError(action, response))
    }
    return await onSuccess(response)
  } catch (err) {
    if (isAbortError(err) && timeout.isTimedOut()) {
      throw new Error(`${action}: Request timed out.`)
    }
    throw err
  } finally {
    timeout.cleanup()
  }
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
  const normalizedKeys = keys
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (c) => (c === 'đ' ? 'd' : 'D'))
  const sanitizedKeys =
    (normalizedKeys.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'analysis')
      .slice(0, 120)
      .replace(/_+$/g, '') || 'analysis'
  const fileName = `${prefix}_${sanitizedKeys}_${Date.now()}.md`

  return gistFetch(
    'Failed to create gist',
    AI_RESULTS_GIST_ID,
    {
      method: 'PATCH',
      headers: buildGistHeaders(trimmedToken, true),
      body: JSON.stringify({
        description: 'BioMarker AI Result',
        files: {
          [fileName]: {
            content,
          },
        },
      }),
    },
    signal,
    async (response) => {
      const data = await parseGistJson(response, 'Failed to create gist')
      const htmlUrl = typeof data?.html_url === 'string' ? data.html_url : ''
      try {
        const parsedUrl = new URL(htmlUrl)
        if (
          parsedUrl.origin !== 'https://gist.github.com' ||
          parsedUrl.username !== '' ||
          parsedUrl.password !== '' ||
          parsedUrl.pathname.length <= 1
        ) {
          throw new Error('Unexpected URL')
        }
        return parsedUrl.href
      } catch {
        throw new Error('Failed to create gist: Invalid URL returned by GitHub.')
      }
    },
  )
}

export async function getGistFiles(
  token?: string | null,
  signal?: AbortSignal,
): Promise<GistFile[]> {
  return gistFetch(
    'Failed to fetch gist files',
    AI_RESULTS_GIST_ID,
    {
      method: 'GET',
      cache: 'no-store',
      headers: buildGistHeaders(token),
    },
    signal,
    async (response) => {
      const data = await parseGistJson(response, 'Failed to fetch gist files')
      if (!data?.files || typeof data.files !== 'object' || Array.isArray(data.files)) return []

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
    },
  )
}

export async function fetchQuickNote(
  token?: string | null,
  gistId = QUICK_NOTE_GIST_ID,
  filename = QUICK_NOTE_FILENAME,
  signal?: AbortSignal,
): Promise<{ content: string; truncated: boolean }> {
  return gistFetch(
    'Failed to fetch note',
    gistId,
    {
      method: 'GET',
      cache: 'no-store',
      headers: buildGistHeaders(token),
    },
    signal,
    async (response) => {
      const data = await parseGistJson(response, 'Failed to fetch note')
      const fileObj =
        data?.files &&
        typeof data.files === 'object' &&
        !Array.isArray(data.files) &&
        Object.hasOwn(data.files, filename)
          ? data.files[filename]
          : undefined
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
      return {
        content: typeof fileObj.content === 'string' ? fileObj.content : '',
        truncated: false,
      }
    },
  )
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

  await gistFetch(
    'Failed to save note',
    gistId,
    {
      method: 'PATCH',
      headers: buildGistHeaders(trimmedToken, true),
      body: JSON.stringify({
        description: 'Quick Notes',
        files: {
          [filename]: {
            content: content === '' ? ' ' : content,
          },
        },
      }),
    },
    signal,
    async () => {},
  )
}
