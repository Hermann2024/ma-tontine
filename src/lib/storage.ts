import type { AppState } from '../types'

const API_URL = '/api/state'

export async function loadState(): Promise<AppState | null> {
  try {
    const res = await fetch(API_URL)
    if (!res.ok) return null
    const data = (await res.json()) as { state?: AppState | null }
    return data.state ?? null
  } catch {
    return null
  }
}

export async function saveState(state: AppState): Promise<void> {
  const res = await fetch(API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  })
  if (!res.ok) {
    throw new Error('Échec de sauvegarde')
  }
}

export function uid(): string {
  return crypto.randomUUID()
}
