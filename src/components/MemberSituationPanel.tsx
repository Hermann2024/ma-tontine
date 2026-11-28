import { formatMoney } from '../lib/finance'
import { downloadGroupSituationPdf } from '../lib/groupSituationPdf'
import { displayName } from '../lib/members'
import {
  computeMemberMonthSituations,
  computeYearReadiness,
} from '../lib/memberSituation'
import { latestSessionMonth } from '../lib/yearReview'
import type {
  AidEvent,
  Loan,
  Member,
  MonthSession,
} from '../types'

interface Props {
  session: MonthSession
  sessions: MonthSession[]
  members: Member[]
  loans: Loan[]
  aidFundBalances: Record<string, number>
  aidEvents: AidEvent[]
  /** Si défini : n'affiche que ce membre (vue adhérent) */
  filterMemberId?: string | null
}

export function MemberSituationPanel({
  session,
  sessions,
  members,
  loans,
  aidFundBalances,
  aidEvents,
  filterMemberId = null,
}: Props) {
  // Toujours arrêter la situation à jan → dernier mois de l'année (ex. novembre),
  // pas seulement à la séance courante (ex. février).
  const asOfMonth = latestSessionMonth(sessions, session.year)
  const memberOnly = Boolean(filterMemberId)
  const visibleMembers = memberOnly
    ? members.filter((m) => m.id === filterMemberId)
    : members
  const situations = computeMemberMonthSituations(
    session,
    sessions,
    visibleMembers,
    loans,
    aidFundBalances,
  ).filter((s) => !filterMemberId || s.memberId === filterMemberId)
  const readiness = computeYearReadiness(
    session.year,
    asOfMonth,
    members,
    sessions,
    loans,
    aidFundBalances,
    aidEvents,
  )

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>{memberOnly ? 'Ma situation' : 'Situation des membres'}</h2>
          <p>
            {memberOnly
              ? 'Ta situation personnelle pour la réunion (invisible aux autres adhérents).'
              : 'Récapitulatif de la séance et préparation de fin d’année (échéanciers, emprunts, épargne, retour en caisse). Réservé au bureau.'}
          </p>
        </div>
        {!memberOnly && (
        <button
          type="button"
          className="btn btn-gold"
          title="PDF de la situation de tous les membres — à poster dans le groupe"
          onClick={() =>
            downloadGroupSituationPdf({
              year: session.year,
              asOfMonth,
              members,
              sessions,
              loans,
              aidFundBalances,
              aidEvents,
            })
          }
        >
          Télécharger situation complète
        </button>
        )}
      </div>

      {!memberOnly && (
      <div className="stats" style={{ marginBottom: '1rem' }}>
        <div className="stat">
          <label>Séances clôturées</label>
          <strong>
            {readiness.closedCount}/{readiness.sessionsCount}
          </strong>
        </div>
        <div className="stat">
          <label>Solde retour en caisse</label>
          <strong>{formatMoney(readiness.retourEnCaisseSolde)}</strong>
        </div>
        <div className="stat">
          <label>Échéanciers restants</label>
          <strong>{formatMoney(readiness.totalEcheanciersRestants)}</strong>
        </div>
        <div className="stat">
          <label>Capital emprunts</label>
          <strong>{formatMoney(readiness.totalCapitalEmprunts)}</strong>
        </div>
        <div className="stat">
          <label>Intérêts dus (période)</label>
          <strong>{formatMoney(readiness.totalInteretsEmpruntsDus)}</strong>
        </div>
        <div className="stat">
          <label>Épargne cumulée</label>
          <strong>{formatMoney(readiness.totalEpargne)}</strong>
        </div>
        <div className="stat">
          <label>Intérêts épargne prévus</label>
          <strong>{formatMoney(readiness.totalInteretsPrevus)}</strong>
        </div>
      </div>
      )}

      {!memberOnly && readiness.issues.length > 0 && (
        <>
          <h3 className="integrity-subtitle">Points d&apos;attention {session.year}</h3>
          <ul className="integrity-list">
            {readiness.issues.map((issue) => (
              <li
                key={issue.id}
                className={
                  issue.level === 'danger'
                    ? 'integrity-error'
                    : issue.level === 'warn'
                      ? 'integrity-warn'
                      : 'integrity-ok'
                }
              >
                <span className="integrity-pill">
                  {issue.level === 'danger'
                    ? 'Urgent'
                    : issue.level === 'warn'
                      ? 'Attention'
                      : 'Info'}
                </span>
                <div>
                  <strong>{issue.title}</strong>
                  <p>{issue.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className="integrity-subtitle">Tableau récapitulatif — séance</h3>
      <div className="table-wrap cell-grid">
        <table className="grid-table" style={{ minWidth: 1400 }}>
          <thead>
            <tr>
              <th>Membre</th>
              <th>Cotisation</th>
              <th>Suggérée</th>
              <th>Cotisation reçue</th>
              <th>Épargne</th>
              <th>Emprunt</th>
              <th>Remb. cap.</th>
              <th>Remb. int.</th>
              <th>Échéancier restant</th>
              <th>Mensualité</th>
              <th>Capital dû</th>
              <th>Intérêts dus</th>
              <th>Fond d&apos;aide</th>
            </tr>
          </thead>
          <tbody>
            {situations.map((r) => {
              const member = members.find((m) => m.id === r.memberId)
              if (!member) return null
              return (
                <tr key={r.memberId}>
                  <td className="name-cell">
                    {displayName(member)}
                    {r.isPostulant ? ' ★' : ''}
                  </td>
                  <td>{formatMoney(r.cotisation)}</td>
                  <td>{formatMoney(r.cotisationSuggeree)}</td>
                  <td>{formatMoney(r.potRecu)}</td>
                  <td>{formatMoney(r.epargne)}</td>
                  <td>{formatMoney(r.emprunt)}</td>
                  <td>{formatMoney(r.remboursement)}</td>
                  <td>{formatMoney(r.remboursementInteret)}</td>
                  <td>
                    <strong>{formatMoney(r.echeancierRestant)}</strong>
                  </td>
                  <td>{formatMoney(r.mensualiteAjustee)}</td>
                  <td>{formatMoney(r.capitalEmpruntDu)}</td>
                  <td>{formatMoney(r.interetsEmpruntDus)}</td>
                  <td>{formatMoney(r.fondAideSolde)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
