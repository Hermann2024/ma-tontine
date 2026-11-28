import { useMemo } from 'react'
import { formatMoney } from '../lib/finance'
import { displayName } from '../lib/members'
import {
  buildPreviousMonthRecap,
  findPreviousSession,
} from '../lib/previousMonth'
import { aidEventKindLabel } from '../lib/aidFund'
import type { AidEvent, Loan, Member, MonthSession } from '../types'

interface Props {
  current: MonthSession
  sessions: MonthSession[]
  members: Member[]
  loans: Loan[]
  aidEvents: AidEvent[]
}

function eventLabel(e: AidEvent, members: Member[]): string {
  const m = members.find((x) => x.id === e.beneficiaryId)
  const name = m ? displayName(m) : '—'
  const kind =
    e.kind === 'deuil' ? `Deuil (${e.reason})` : aidEventKindLabel(e.kind)
  return `${kind} → ${name} : ${formatMoney(e.totalReceived)}`
}

export function PreviousMonthPanel({
  current,
  sessions,
  members,
  loans,
  aidEvents,
}: Props) {
  const recap = useMemo(() => {
    const prev = findPreviousSession(sessions, current)
    if (!prev) return null
    return buildPreviousMonthRecap(prev, members, loans, aidEvents)
  }, [sessions, current, members, loans, aidEvents])

  if (!recap) {
    return (
      <section className="panel previous-month">
        <div className="panel-head">
          <div>
            <h2>Infos mois dernier</h2>
          </div>
        </div>
        <div className="empty">Aucune séance précédente à rappeler.</div>
      </section>
    )
  }

  return (
    <section className="panel previous-month">
      <div className="panel-head">
        <div>
          <h2>Infos mois dernier</h2>
        </div>
        <span className="pill">{recap.label}</span>
      </div>

      {recap.retourEnCaisse > 0 && (
        <div className="retour-caisse-banner">
          <span>Retour en caisse à rappeler</span>
          <strong>{formatMoney(recap.retourEnCaisse)}</strong>
        </div>
      )}

      <div className="previous-month-grid">
        <div className="previous-month-block">
          <h3>Totaux</h3>
          <ul>
            <li>
              <span>Cotisations</span>
              <strong>{formatMoney(recap.totals.cotisation)}</strong>
            </li>
            <li>
              <span>Parts prises</span>
              <strong>{formatMoney(recap.potAllocated)}</strong>
            </li>
            <li className={recap.retourEnCaisse > 0 ? 'is-highlight' : undefined}>
              <span>Retour en caisse</span>
              <strong>{formatMoney(recap.retourEnCaisse)}</strong>
            </li>
            <li>
              <span>Fond de caisse</span>
              <strong>{formatMoney(recap.totals.fondDeCaisse)}</strong>
            </li>
            <li>
              <span>Épargne</span>
              <strong>{formatMoney(recap.totals.epargne)}</strong>
            </li>
            <li>
              <span>Repas</span>
              <strong>{formatMoney(recap.totals.repas)}</strong>
            </li>
            <li>
              <span>Projet</span>
              <strong>{formatMoney(recap.totals.projet)}</strong>
            </li>
            <li>
              <span>Emprunts</span>
              <strong>{formatMoney(recap.totals.emprunt)}</strong>
            </li>
            <li>
              <span>Remb. capital</span>
              <strong>{formatMoney(recap.remboursementsCapital)}</strong>
            </li>
            <li>
              <span>Remb. intérêts</span>
              <strong>{formatMoney(recap.remboursementsInteret)}</strong>
            </li>
          </ul>
        </div>

        <div className="previous-month-block">
          <h3>Cotisation &amp; bureau</h3>
          <ul>
            <li>
              <span>Postulants</span>
              <strong className="previous-month-wrap">
                {recap.beneficiariesLabel}
              </strong>
            </li>
            <li>
              <span>Président</span>
              <strong>{recap.bureauLabels.president}</strong>
            </li>
            <li>
              <span>Trésorier</span>
              <strong>{recap.bureauLabels.tresorier}</strong>
            </li>
            <li>
              <span>Censeur</span>
              <strong>{recap.bureauLabels.censeur}</strong>
            </li>
            <li>
              <span>Commissaire</span>
              <strong>{recap.bureauLabels.commissaire}</strong>
            </li>
            <li>
              <span>Emprunts créés</span>
              <strong>
                {recap.empruntsCrees} ({formatMoney(recap.empruntsMontant)})
              </strong>
            </li>
          </ul>
        </div>

        <div className="previous-month-block">
          <h3>Occasions &amp; compte rendu</h3>
          {recap.aidEvents.length === 0 ? (
            <p className="previous-month-muted">Aucune occasion (deuil / naissance).</p>
          ) : (
            <ul>
              {recap.aidEvents.map((e) => (
                <li key={e.id}>
                  <span>{e.date}</span>
                  <strong className="previous-month-wrap">
                    {eventLabel(e, members)}
                  </strong>
                </li>
              ))}
            </ul>
          )}
          {recap.compteRendu ? (
            <p className="previous-month-cr">{recap.compteRendu}</p>
          ) : (
            <p className="previous-month-muted">Pas de compte rendu.</p>
          )}
        </div>
      </div>
    </section>
  )
}
