import { useMemo, useState } from 'react'
import {
  computeYearEndSettlement,
  formatDateFr,
  formatMoney,
} from '../lib/finance'
import { displayName } from '../lib/members'
import { computeMemberYearReviews } from '../lib/yearReview'
import type {
  AidEvent,
  Loan,
  Member,
  MonthSession,
  YearEndSettlement,
} from '../types'

interface Props {
  year: number
  members: Member[]
  sessions: MonthSession[]
  loans: Loan[]
  settlements: YearEndSettlement[]
  aidFundBalances: Record<string, number>
  aidEvents: AidEvent[]
  onMarkPaid: (year: number, paid: boolean, snapshot: YearEndSettlement) => void
}

export function YearEndPanel({
  year: initialYear,
  members,
  sessions,
  loans,
  settlements,
  aidFundBalances,
  aidEvents,
  onMarkPaid,
}: Props) {
  const yearsFromData = useMemo(() => {
    const set = new Set<number>()
    sessions.forEach((s) => set.add(s.year))
    loans.forEach((l) => {
      if (l.repaidAt) set.add(Number(l.repaidAt.slice(0, 4)))
      set.add(Number(l.borrowDate.slice(0, 4)))
    })
    aidEvents.forEach((e) => set.add(e.year))
    set.add(initialYear)
    return [...set].sort((a, b) => b - a)
  }, [sessions, loans, aidEvents, initialYear])

  const [year, setYear] = useState(initialYear)
  const existing = settlements.find((s) => s.year === year)
  const settlement = computeYearEndSettlement(
    year,
    members,
    sessions,
    loans,
    existing,
  )
  const reviews = computeMemberYearReviews(
    year,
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
          <h2>Bilan de fin d&apos;année</h2>
        </div>
        <div className="field">
          <label htmlFor="bilan-annee">Année</label>
          <select
            id="bilan-annee"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {yearsFromData.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="stats" style={{ marginBottom: '1rem' }}>
        <div className="stat">
          <label>Épargne totale</label>
          <strong>{formatMoney(settlement.totalEpargne)}</strong>
        </div>
        <div className="stat">
          <label>Intérêts</label>
          <strong>{formatMoney(settlement.totalInterets)}</strong>
        </div>
        <div className="stat">
          <label>Total épargne + intérêts</label>
          <strong>{formatMoney(settlement.totalGeneral)}</strong>
        </div>
        <div className="stat">
          <label>Statut</label>
          <strong>
            {settlement.verse ? (
              <span className="badge badge-ok">Versé</span>
            ) : (
              <span className="badge badge-warn">En attente</span>
            )}
          </strong>
        </div>
      </div>

      {members.length === 0 ? (
        <div className="empty">Aucun membre</div>
      ) : (
        <div className="table-wrap cell-grid">
          <table className="grid-table" style={{ minWidth: 1580 }}>
            <thead>
              <tr>
                <th>Membre</th>
                <th>Cotisations</th>
                <th>Repas</th>
                <th>Projet</th>
                <th>Fond caisse</th>
                <th>Emprunts</th>
                <th>Rembours.</th>
                <th>Remb. intérêt</th>
                <th>Pots reçus</th>
                <th>Échéancier restant</th>
                <th>Intérêts épargne</th>
                <th>Total épargne</th>
                <th>Emprunts actifs</th>
                <th>Capital dû</th>
                <th>Fond d&apos;aide</th>
                <th>À recompléter</th>
                <th>Deuils reçus</th>
                <th>Deuils versés</th>
                <th>Naissances reçues</th>
                <th>Naissances versées</th>
              </tr>
            </thead>
            <tbody>
              {reviews.map((r) => {
                const member = members.find((m) => m.id === r.memberId)
                if (!member) return null
                return (
                  <tr key={r.memberId}>
                    <td className="name-cell">{displayName(member)}</td>
                    <td>{formatMoney(r.cotisation)}</td>
                    <td>{formatMoney(r.repas)}</td>
                    <td>{formatMoney(r.projet)}</td>
                    <td>{formatMoney(r.fondDeCaisse)}</td>
                    <td>{formatMoney(r.emprunt)}</td>
                    <td>{formatMoney(r.remboursement)}</td>
                    <td>{formatMoney(r.remboursementInteret)}</td>
                    <td>
                      {formatMoney(r.potsRecus)}
                      {r.potsCount > 0 ? ` (${r.potsCount})` : ''}
                    </td>
                    <td>{formatMoney(r.echeancierRestant)}</td>
                    <td>{formatMoney(r.epargneInterets)}</td>
                    <td>
                      <strong>{formatMoney(r.totalEpargnePlusInterets)}</strong>
                    </td>
                    <td>{r.empruntsActifs}</td>
                    <td>{formatMoney(r.capitalRestantEmprunts)}</td>
                    <td>{formatMoney(r.fondAideSolde)}</td>
                    <td>{formatMoney(r.fondAideARecompleter)}</td>
                    <td>{formatMoney(r.deuilsRecus)}</td>
                    <td>{formatMoney(r.deuilsContribues)}</td>
                    <td>{formatMoney(r.naissancesRecues)}</td>
                    <td>{formatMoney(r.naissancesContribuees)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="actions" style={{ marginTop: '1rem' }}>
        {!settlement.verse ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (
                confirm(
                  `Marquer l'épargne et les intérêts ${year} comme versés ?`,
                )
              ) {
                onMarkPaid(year, true, settlement)
              }
            }}
          >
            Marquer épargne + intérêts versés
          </button>
        ) : (
          <>
            <span style={{ color: 'var(--ink-soft)', fontSize: '0.92rem' }}>
              Versé le {settlement.verseAt ? formatDateFr(settlement.verseAt) : '—'}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onMarkPaid(year, false, settlement)}
            >
              Annuler le marquage
            </button>
          </>
        )}
      </div>
    </section>
  )
}
