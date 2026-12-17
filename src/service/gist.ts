import { GistFile } from './gist.types'
import { AI_RESULTS_GIST_ID, QUICK_NOTE_FILENAME, QUICK_NOTE_GIST_ID } from '../config/gist'

async function formatGistError(action: string, response: Response): Promise<string> {
  let detail = response.statusText
  try {
    const errBody = await response.json()
    if (errBody && typeof errBody.message === 'string' && errBody.message) {
      detail = errBody.message
    }
  } catch {
    // Ignore non-JSON error body
  }
  const statusPart = response.status ? `${response.status}` : ''
  const suffix = [statusPart, detail].filter(Boolean).join(' ')
  return suffix ? `${action}: ${suffix}` : action
}

export async function createGist(content: string, token: string, keys: string): Promise<string> {
  const trimmedToken = token.trim()
  if (!trimmedToken) {
    throw new Error('Gist token is required to create a gist.')
  }
  const prefix = 'biomarker'
  const sanitizedKeys = keys.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'analysis'
  const fileName = `${prefix}_${sanitizedKeys}_${Date.now()}.md`
  const response = await fetch(`https://api.github.com/gists/${AI_RESULTS_GIST_ID}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${trimmedToken}`,
    },
    body: JSON.stringify({
      description: 'BioMarker AI Result',
      public: false,
      files: {
        [fileName]: {
          content,
        },
      },
    }),
  })

  if (!response.ok) {
    throw new Error(await formatGistError('Failed to create gist', response))
  }

  const data = await response.json()
  return data.html_url
}

export async function getGistFiles(token?: string | null): Promise<GistFile[]> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  const trimmedToken = token?.trim()
  if (trimmedToken) {
    headers.Authorization = `Bearer ${trimmedToken}`
  }

  const response = await fetch(`https://api.github.com/gists/${AI_RESULTS_GIST_ID}`, {
    method: 'GET',
    headers,
  })

  if (!response.ok) {
    throw new Error(await formatGistError('Failed to fetch gist files', response))
  }

  const data = await response.json()
  if (!data.files) return []

  return (Object.values(data.files) as { filename: string; content?: string | null }[]).map(
    (file) => ({
      filename: file.filename,
      content: file.content || '',
    }),
  )
}

export async function fetchQuickNote(
  token?: string | null,
  gistId = QUICK_NOTE_GIST_ID,
  filename = QUICK_NOTE_FILENAME,
): Promise<string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  }
  const trimmedToken = token?.trim()
  if (trimmedToken) {
    headers.Authorization = `Bearer ${trimmedToken}`
  }

  const response = await fetch(`https://api.github.com/gists/${gistId}`, {
    method: 'GET',
    headers,
  })

  if (!response.ok) {
    throw new Error(await formatGistError('Failed to fetch note', response))
  }

  const data = await response.json()
  const fileObj = data.files?.[filename]
  if (!fileObj || fileObj.content === ' ') {
    return ''
  }
  return fileObj.content || ''
}

export async function saveQuickNote(
  content: string,
  token: string,
  gistId = QUICK_NOTE_GIST_ID,
  filename = QUICK_NOTE_FILENAME,
): Promise<void> {
  const trimmedToken = token.trim()
  if (!trimmedToken) {
    throw new Error('Gist token is required to save notes.')
  }

  const response = await fetch(`https://api.github.com/gists/${gistId}`, {
    method: 'PATCH',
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
}
