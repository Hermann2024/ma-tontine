import type { AppState } from '../types'

const API_URL = '/api/state'
const LOCAL_MIRROR_KEY = 'ma-tontine-local-mirror-v1'

export function stateWeight(state: AppState | null | undefined): number {
  if (!state || !Array.isArray(state.sessions)) return 0
  let weight = 0
  for (const s of state.sessions) {
    for (const e of s.entries ?? []) {
      weight += Number(e.cotisation || 0)
      weight += Number(e.emprunt || 0)
      weight += Number(e.remboursement || 0)
      weight += Number(e.epargne || 0)
    }
    for (const b of s.beneficiaries ?? []) {
      weight += Number(b.amount || 0)
    }
    weight += Number(s.retourEnCaisseCredited || 0)
    weight += Number(s.retourEnCaisseUsed || 0)
  }
  weight += (state.loans?.length ?? 0) * 500
  weight += state.sessions.length * 50
  return Math.round(weight)
}

export function saveLocalMirror(state: AppState): void {
  try {
    const payload = {
      savedAt: new Date().toISOString(),
      weight: stateWeight(state),
      state,
    }
    localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify(payload))
  } catch {
    /* quota / private mode */
  }
}

export function loadLocalMirror(): {
  state: AppState
  savedAt: string
  weight: number
} | null {
  try {
    const raw = localStorage.getItem(LOCAL_MIRROR_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as {
      state?: AppState
      savedAt?: string
      weight?: number
    }
    if (!parsed.state?.sessions || !Array.isArray(parsed.state.sessions)) {
      return null
    }
    return {
      state: parsed.state,
      savedAt: parsed.savedAt || '',
      weight: parsed.weight ?? stateWeight(parsed.state),
    }
  } catch {
    return null
  }
}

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

export async function saveState(
  state: AppState,
  options?: { keepalive?: boolean; force?: boolean },
): Promise<void> {
  const url = options?.force ? `${API_URL}?force=1` : API_URL
  const res = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
    keepalive: options?.keepalive ?? false,
  })
  if (!res.ok) {
    let detail = 'Échec de sauvegarde'
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) detail = body.error
    } catch {
      /* ignore */
    }
    const err = new Error(detail) as Error & { status?: number }
    err.status = res.status
    throw err
  }
  saveLocalMirror(state)
}

/** Télécharge une copie JSON complète (à garder hors Docker). */
export function downloadStateBackup(state: AppState): void {
  const stamp = new Date().toISOString().slice(0, 10)
  const blob = new Blob([JSON.stringify(state, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ma-tontine-sauvegarde-${stamp}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export async function importStateBackupFile(file: File): Promise<AppState> {
  const text = await file.text()
  const parsed = JSON.parse(text) as AppState | { state: AppState }
  const state =
    'sessions' in parsed && Array.isArray(parsed.sessions)
      ? (parsed as AppState)
      : (parsed as { state: AppState }).state
  if (!state?.sessions || !Array.isArray(state.sessions)) {
    throw new Error('Fichier invalide : pas de séances')
  }
  await saveState(state, { force: true })
  return state
}

export type ServerBackupInfo = {
  name: string
  bytes: number
  mtime: string
  kind?: string
}

export async function listServerBackups(): Promise<{
  backups: ServerBackupInfo[]
  lastGood: ServerBackupInfo | null
}> {
  const res = await fetch('/api/backup/list')
  if (!res.ok) throw new Error('Liste des sauvegardes indisponible')
  return (await res.json()) as {
    backups: ServerBackupInfo[]
    lastGood: ServerBackupInfo | null
  }
}

export async function restoreServerBackup(name: string): Promise<void> {
  const res = await fetch('/api/backup/restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  if (!res.ok) {
    let detail = 'Restauration impossible'
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) detail = body.error
    } catch {
      /* ignore */
    }
    throw new Error(detail)
  }
}

export function uid(): string {
  return crypto.randomUUID()
}
