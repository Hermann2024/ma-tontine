import { computePotShareSummary, potTotalFromCotisations } from './beneficiaries'
import { round2 } from './finance'
import { MONTHS_FR, type MonthSession } from '../types'

/** Pot distribuable = cotisations + prélèvement sur le retour en caisse */
export function potTotalWithRetour(session: MonthSession): number {
  return round2(
    potTotalFromCotisations(session) + (session.retourEnCaisseUsed || 0),
  )
}

/**
 * Déficit actuel : souhaits postulants − pot (cotisations + retour déjà prélevé).
 * Ex. novembre : Thierry + William > cotisations → besoin d'un apport retour en caisse.
 */
export function potAllocationDeficit(session: MonthSession): number {
  const share = computePotShareSummary(session, potTotalWithRetour(session))
  return share.overAllocated ? round2(Math.abs(share.remaining)) : 0
}

export interface RetourCoverPlan {
  /** Manque encore à combler sur le pot courant */
  deficit: number
  /** Solde retour encore utilisable (y compris le used actuel de la séance) */
  available: number
  /** Montant à ajouter au prélèvement retour */
  coverAmount: number
  /** Nouveau total retourEnCaisseUsed après couverture */
  newUsed: number
  /** true si le déficit peut être entièrement couvert */
  fullyCoverable: boolean
  /** Reste non couvrable si solde insuffisant */
  uncovered: number
}

/**
 * Calcule combien prélever sur le retour en caisse des mois précédents
 * pour compléter le pot quand les souhaits dépassent les cotisations.
 */
export function computeRetourCoverPlan(
  sessions: MonthSession[],
  session: MonthSession,
): RetourCoverPlan {
  const deficit = potAllocationDeficit(session)
  const available = availableRetourToUse(sessions, session)
  const coverAmount = round2(Math.min(deficit, Math.max(0, available)))
  const newUsed = round2((session.retourEnCaisseUsed || 0) + coverAmount)
  const uncovered = round2(Math.max(0, deficit - coverAmount))
  return {
    deficit,
    available,
    coverAmount,
    newUsed,
    fullyCoverable: deficit <= 0.009 || uncovered <= 0.009,
    uncovered,
  }
}

/** Reliquat du pot de cette séance (après souhaits), pas encore forcément crédité */
export function sessionRetourLeftover(session: MonthSession): number {
  const share = computePotShareSummary(session, potTotalWithRetour(session))
  return share.overAllocated ? 0 : share.retourEnCaisse
}

export function sessionLabel(session: MonthSession): string {
  return `${session.day} ${MONTHS_FR[session.month - 1]} ${session.year}`
}

function sessionOrder(a: MonthSession, b: MonthSession): number {
  return (
    a.year - b.year ||
    a.month - b.month ||
    a.day - b.day ||
    a.id.localeCompare(b.id)
  )
}

/**
 * Solde disponible = sommes créditées à la clôture − prélèvements saisis.
 * Sert pour le mois en cours et les mois suivants.
 */
export function computeRetourEnCaisseBalance(sessions: MonthSession[]): number {
  let credited = 0
  let used = 0
  for (const s of sessions) {
    credited += s.retourEnCaisseCredited || 0
    used += s.retourEnCaisseUsed || 0
  }
  return round2(Math.max(0, credited - used))
}

/** Montant encore prélevable sur le solde pour la séance courante */
export function availableRetourToUse(
  sessions: MonthSession[],
  session: MonthSession,
): number {
  const balance = computeRetourEnCaisseBalance(sessions)
  // Le prélèvement déjà saisi sur cette séance est déjà déduit du solde :
  // on le rajoute pour permettre de le modifier à la hausse jusqu'au max.
  return round2(balance + (session.retourEnCaisseUsed || 0))
}

export interface RetourHistoryLine {
  sessionId: string
  label: string
  credited: number
  used: number
  closed: boolean
}

export function retourEnCaisseHistory(
  sessions: MonthSession[],
): RetourHistoryLine[] {
  return [...sessions]
    .sort(sessionOrder)
    .filter(
      (s) =>
        (s.retourEnCaisseCredited || 0) > 0.009 ||
        (s.retourEnCaisseUsed || 0) > 0.009 ||
        (!s.closed && sessionRetourLeftover(s) > 0.009),
    )
    .map((s) => ({
      sessionId: s.id,
      label: sessionLabel(s),
      credited: s.closed
        ? round2(s.retourEnCaisseCredited || 0)
        : sessionRetourLeftover(s),
      used: round2(s.retourEnCaisseUsed || 0),
      closed: Boolean(s.closed),
    }))
}

/**
 * Parcourt les séances dans l'ordre et complète automatiquement les pots
 * trop attribués avec le retour en caisse disponible des mois précédents
 * (ex. novembre : Thierry + William).
 */
export function applyRetourCoversToSessions(
  sessions: MonthSession[],
): MonthSession[] {
  const sorted = [...sessions].sort(sessionOrder)
  const next = new Map(sessions.map((s) => [s.id, { ...s }]))
  let runningCredited = 0
  let runningUsed = 0

  for (const raw of sorted) {
    const session = next.get(raw.id)!
    const priorBalance = round2(Math.max(0, runningCredited - runningUsed))
    const available = round2(priorBalance + (session.retourEnCaisseUsed || 0))
    const share = computePotShareSummary(session, potTotalWithRetour(session))
    const deficit = share.overAllocated
      ? round2(Math.abs(share.remaining))
      : 0
    const cover = round2(Math.min(deficit, Math.max(0, available)))
    if (cover > 0.009) {
      session.retourEnCaisseUsed = round2(
        (session.retourEnCaisseUsed || 0) + cover,
      )
      next.set(session.id, session)
    }

    runningUsed = round2(runningUsed + (session.retourEnCaisseUsed || 0))
    if (session.closed) {
      runningCredited = round2(
        runningCredited + (session.retourEnCaisseCredited || 0),
      )
    } else {
      runningCredited = round2(
        runningCredited + sessionRetourLeftover(session),
      )
    }
  }

  return sessions.map((s) => next.get(s.id) ?? s)
}
